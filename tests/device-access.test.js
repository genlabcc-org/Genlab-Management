import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'
import handler from '../api/hikvision/bridge.js'
import { assertDeviceAction, resolveDeviceAccess, visiblePunches } from '../server/deviceAccess.js'
import { hccFetchAttendanceHistory, resolveHccCredentials } from '../server/hikCentralConnect.js'

const fakeDb = (tables) => ({
  from: (table) => ({
    select: () => ({
      eq: async (column, value) => ({
        data: (tables[table] || []).filter((row) => row[column] === value),
        error: null,
      }),
    }),
  }),
})

const user = { localId: 'u1', email: 'Person@Example.com' }
const profile = (data) => [{ id: 'u1', data: { email: 'person@example.com', ...data } }]
const employee = (status = 'Active') => [
  { id: 'e1', email: 'person@example.com', device_person_id: 'A2', data: { status } },
]

test('admin access follows the stored role and an active employee record', async () => {
  const access = (users, employees = []) => resolveDeviceAccess(fakeDb({ users, employees }), user)

  assert.equal((await access(profile({ role: 'admin' }))).isAdmin, true)
  assert.equal((await access(profile({ role: 'admin', employeeId: 'e1' }), employee())).isAdmin, true)
  assert.equal((await access(profile({ role: 'admin', employeeId: 'e1' }), employee('Inactive'))).isAdmin, false)
  assert.equal((await access(profile({ role: 'admin', employeeId: 'gone' }))).isAdmin, false)
  assert.deepEqual(await access(profile({ role: 'employee', employeeId: 'e1' }), employee()), {
    isAdmin: false,
    personId: 'a2',
  })
  await assert.rejects(access([]), { status: 403 })
  await assert.rejects(access([{ id: 'u1', data: { email: 'other@example.com', role: 'admin' } }]), { status: 403 })
})

test('employees may only read latest scans, and only their own', () => {
  const staff = { isAdmin: false, personId: 'a2' }
  const punches = [{ employeeNo: 'A2' }, { employeeNo: '2' }, { employeeNo: '' }]

  assert.doesNotThrow(() => assertDeviceAction(staff, 'latest-punches'))
  for (const action of ['full-dump', 'users', 'events', 'push-users', 'delete-user', 'upload-face']) {
    assert.throws(() => assertDeviceAction(staff, action), { status: 403 })
    assert.doesNotThrow(() => assertDeviceAction({ isAdmin: true, personId: '' }, action))
  }
  assert.deepEqual(visiblePunches(staff, punches), [{ employeeNo: 'A2' }])
  assert.deepEqual(visiblePunches({ isAdmin: false, personId: '' }, punches), [])
  assert.equal(visiblePunches({ isAdmin: true, personId: '' }, punches).length, 3)
})

test('the deployed device API rejects requests without a sign-in', async () => {
  const call = async (method, action) => {
    const res = { setHeader() {}, end(body) { this.body = JSON.parse(body) } }
    await handler({ method, headers: {}, query: { action }, body: { employeeNo: '1' } }, res)
    return res.statusCode
  }
  assert.equal(await call('POST', 'delete-user'), 401)
  assert.equal(await call('POST', 'full-dump'), 401)
  assert.equal(await call('POST', 'latest-punches'), 401)
  assert.equal(await call('GET', 'full-dump'), 405)
})

test('the cloud address comes from the server settings, and history reports when it is incomplete', async (t) => {
  process.env.HIK_CLOUD_APP_KEY = 'key'
  process.env.HIK_CLOUD_SECRET_KEY = 'secret'
  process.env.HIK_CLOUD_DOMAIN = 'https://cloud.test'
  assert.equal(resolveHccCredentials().domain, 'https://cloud.test')

  let total = 450
  const hosts = new Set()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    hosts.add(new URL(url).host)
    if (String(url).includes('token/get')) {
      return Response.json({ errorCode: '0', data: { accessToken: 't', areaDomain: 'https://cloud.test' } })
    }
    const { pageIndex, pageSize, searchCriteria } = JSON.parse(options.body)
    assert.match(searchCriteria.beginTime, /^\d{4}-\d{2}-\d{2}T00:00:00/)
    const rows = Math.max(0, Math.min(pageSize, 450 - (pageIndex - 1) * pageSize))
    return Response.json({ errorCode: '0', data: { totalNum: total, recordList: Array(rows).fill({}) } })
  })
  assert.equal((await hccFetchAttendanceHistory({ allHistory: true })).complete, true)
  total = 9999 // the cloud says there is more, but stops returning rows
  assert.equal((await hccFetchAttendanceHistory({ allHistory: true })).complete, false)
  assert.deepEqual([...hosts], ['cloud.test'])
})
