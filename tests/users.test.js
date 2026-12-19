import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import test from 'node:test'
import { isVerifiedGmailLogin } from '../server/authenticatedRequest.js'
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
  const token = (changes = {}) =>
    'header.' +
    Buffer.from(JSON.stringify({ ...claims, ...changes })).toString('base64url') +
    '.signature'
  assert.equal(isVerifiedGmailLogin(account, token()), true)
  for (const change of [
    { sub: 'different' },
    { email_verified: false },
    { email: 'wrong@gmail.com' },
    { firebase: { ...claims.firebase, sign_in_provider: 'password' } },
    { firebase: { ...claims.firebase, identities: { 'google.com': ['different'] } } },
  ])
    assert.equal(isVerifiedGmailLogin(account, token(change)), false)
  assert.equal(isVerifiedGmailLogin({ ...account, emailVerified: false }, token()), false)
  assert.equal(isVerifiedGmailLogin({ ...account, providerUserInfo: [] }, token()), false)
  assert.equal(isVerifiedGmailLogin(account, 'invalid'), false)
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
