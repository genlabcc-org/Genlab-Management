import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import test from 'node:test'
import { handleAuthenticatedRequest, isVerifiedGmailLogin } from '../server/authenticatedRequest.js'
import { usersRequest, handleUsers } from '../server/usersApi.js'
import { getGroupItemIds } from '../src/constants/permissions.js'
import { modules } from '../src/pages/Finance/model.js'

const user = { localId: 'signed-in', email: 'me@example.test', emailVerified: false }
const db = {
  rpc(name, args) {
    assert.equal(name, 'user_access')
    return { data: args }
  },
}

test('login uses only Firebase identity and ignores claimed roles and verification', async () => {
  const args = await usersRequest(db, user, {
    action: 'login',
    portal: 'employee',
    email: 'admin@example.test',
    verified: true,
    role: 'admin',
    permissions: ['finance-payroll'],
    p_uid: 'admin',
  })
  assert.equal(args.p_uid, user.localId)
  assert.equal(args.p_email, user.email)
  assert.equal(args.p_input.verified, false)
  assert.equal(args.p_input.role, undefined)
  assert.equal(args.p_input.permissions, undefined)
  const res = { setHeader() {}, end() {} }
  await handleUsers({ method: 'POST', headers: {} }, res)
  assert.equal(res.statusCode, 401)
})

test('Users & Role sends an explicit selection including empty lists and rejects unknown pages', async () => {
  const pages = getGroupItemIds('finance')
  assert.deepEqual(
    pages.sort(),
    Object.values(modules)
      .map((m) => m[2])
      .sort(),
  )
  for (const permissions of [pages, [], ['finance-payroll']]) {
    const args = await usersRequest(db, user, { action: 'permissions', id: 'target', permissions })
    assert.equal(args.p_uid, user.localId)
    assert.deepEqual(args.p_input.permissions, permissions)
  }
  await assert.rejects(
    usersRequest(db, user, { action: 'permissions', id: 'target', permissions: ['bogus'] }),
    { status: 400 },
  )
  await assert.rejects(
    usersRequest({ rpc: () => ({ error: { code: '42501' } }) }, user, {
      action: 'role',
      role: 'admin',
      id: 'target',
    }),
    { status: 403 },
  )
})

test('only a matching Google sign-in can reconnect the existing Gmail profile', async () => {
  const account = {
    localId: 'new-uid',
    email: 'Example@gmail.com',
    emailVerified: true,
    providerUserInfo: [
      { providerId: 'google.com', email: 'example@gmail.com', rawId: 'google-subject' },
    ],
  }
  const claims = {
    sub: account.localId,
    email: account.email,
    email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['google-subject'] } },
  }
  assert.equal(isVerifiedGmailLogin(account, claims), true)
  for (const change of [
    { sub: 'different' },
    { email_verified: false },
    { email: 'wrong@gmail.com' },
    { firebase: { ...claims.firebase, sign_in_provider: 'password' } },
    { firebase: { ...claims.firebase, identities: { 'google.com': ['different'] } } },
  ])
    assert.equal(isVerifiedGmailLogin(account, { ...claims, ...change }), false)
  assert.equal(isVerifiedGmailLogin({ ...account, emailVerified: false }, claims), false)
  assert.equal(isVerifiedGmailLogin({ ...account, providerUserInfo: [] }, claims), false)
  assert.equal(isVerifiedGmailLogin(account, null), false)
  const mock = { rpc: (name, args) => ({ data: { name, args } }) }
  const body = { action: 'login', portal: 'admin', verifiedGmail: true, role: 'admin' }
  assert.equal((await usersRequest(mock, account, body)).name, 'user_access')
  const result = await usersRequest(mock, account, body, true)
  assert.equal(result.name, 'google_profile_login')
  assert.equal(result.args.p_uid, account.localId)
  assert.equal(result.args.p_input.role, undefined)
  assert.equal(
    (
      await usersRequest(
        mock,
        account,
        { action: 'permissions', id: 'target', permissions: [] },
        true,
      )
    ).name,
    'user_access',
  )
})

test('shared database rejects the wrong Firebase project before calling any account handler', async (t) => {
  const env = {
    VITE_SUPABASE_URL: 'https://asfntswuapozgzcebvpp.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_test',
    VITE_FIREBASE_API_KEY: 'test',
  }
  const production = 'genlab-management-1e31a'
  const issuer = 'https://securetoken.google.com/'
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ users: [user] }),
  }))
  let calls = 0
  const request = async (claims) => {
    const token = 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test'
    const req = {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      body: { action: 'login' },
    }
    const res = { statusCode: 200, setHeader() {}, end() {} }
    await handleAuthenticatedRequest(req, res, env, () => {
      calls++
      return { allowed: true }
    })
    return res.statusCode
  }
  assert.equal(await request({ aud: 'genlab-management', iss: issuer + 'genlab-management' }), 503)
  assert.equal(await request({ aud: production, iss: issuer + 'other' }), 503)
  assert.equal(await request({}), 503)
  assert.equal(calls, 0)
  assert.equal(await request({ aud: production, iss: issuer + production }), 200)
  assert.equal(calls, 1)
})

test('offboarded employee keeps employee portal login but is still denied admin portal', async () => {
  const inactiveDb = {
    rpc() {
      return { error: { code: 'P0001', message: 'No active account for this email.' } }
    },
    from(table) {
      return {
        select() {
          return {
            eq: () =>
              table === 'users'
                ? { data: [{ id: user.localId, data: { email: user.email, employeeId: 'emp-9' } }] }
                : { data: [] },
            ilike: () =>
              table === 'employees'
                ? { data: [{ id: 'emp-9', email: user.email, data: { status: 'Inactive' } }] }
                : { data: [] },
          }
        },
      }
    },
  }
  const empLogin = await usersRequest(inactiveDb, user, { action: 'login', portal: 'employee' })
  assert.deepEqual(empLogin, {
    allowed: true,
    portal: 'employee',
    permissions: null,
    canAccessAdmin: false,
    canAccessEmployee: true,
  })
  await assert.rejects(
    usersRequest(inactiveDb, user, { action: 'login', portal: 'admin' }),
    { status: 403 },
  )
})
