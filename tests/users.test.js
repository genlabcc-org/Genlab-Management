import assert from 'node:assert/strict'
import test from 'node:test'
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
