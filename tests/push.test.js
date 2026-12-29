import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'
import { pushRequest, resolveFcmCredentials } from '../server/pushApi.js'

const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

const testEnv = {
  FIREBASE_PROJECT_ID: 'genlab-management-1e31a',
  FIREBASE_CLIENT_EMAIL: 'fcm@genlab-management-1e31a.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: privateKey,
}

test('resolveFcmCredentials supports both JSON and individual env vars', () => {
  const fromFields = resolveFcmCredentials(testEnv)
  assert.equal(fromFields.configured, true)
  assert.equal(fromFields.projectId, 'genlab-management-1e31a')

  const fromJson = resolveFcmCredentials({
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: 'proj-json',
      client_email: 'sa@proj-json.iam.gserviceaccount.com',
      private_key: privateKey,
    }),
  })
  assert.equal(fromJson.configured, true)
  assert.equal(fromJson.projectId, 'proj-json')

  const fromQuoted = resolveFcmCredentials({
    FIREBASE_PROJECT_ID: '"genlab-management-1e31a"',
    FIREBASE_CLIENT_EMAIL: '"fcm@genlab-management-1e31a.iam.gserviceaccount.com"',
    FIREBASE_PRIVATE_KEY: `"${privateKey.replace(/\n/g, '\\n')}"`,
  })
  assert.equal(fromQuoted.configured, true)
  assert.equal(fromQuoted.privateKey.startsWith('-----BEGIN PRIVATE KEY-----'), true)
})

test('register derives role strictly from public.users and ignores client-supplied role', async () => {
  let savedRow = null
  const db = {
    from(table) {
      if (table === 'users') {
        return {
          select: () => ({
            eq: () => ({ data: [{ id: 'u1', data: { role: 'employee', employeeId: 'e1' } }] }),
          }),
        }
      }
      return {
        upsert(row) {
          savedRow = row
          return { error: null }
        },
      }
    },
  }

  const res = await pushRequest(
    db,
    { localId: 'u1', email: 'emp@genlab.in' },
    { action: 'register', token: 'a'.repeat(40), role: 'admin' },
    false,
    testEnv,
  )
  assert.equal(res.ok, true)
  assert.equal(res.role, 'employee')
  assert.equal(savedRow.role, 'employee')
  assert.equal(savedRow.employee_id, 'e1')
})

const ADMINS = [
  { id: 'admin-1', data: { role: 'admin' } },
  { id: 'admin-2', data: { role: 'admin', permissions: ['people-leaves', 'people-movement'] } },
  { id: 'admin-3', data: { role: 'admin', permissions: ['finance-invoicing'] } },
  { id: 'former-admin', data: { role: 'employee' } },
]
const DEVICES = [...ADMINS, { id: 'emp-uid' }, { id: 'other-uid' }].map(({ id }) => ({
  token: `${id}-token-0000000000000000`,
  user_id: id,
}))

/** A database with the devices above; `attendance` holds the saved movements. */
function alertDb({ attendance = [], leaves = [], employees = [], deleted = [] } = {}) {
  const tables = {
    users: [
      ...ADMINS,
      { id: 'emp-uid', data: { role: 'employee', name: 'Kaviya', employeeId: 'e1' } },
      { id: 'other-uid', data: { role: 'employee', employeeId: 'e2' } },
    ],
    push_tokens: DEVICES,
    attendance,
    leave_requests: leaves,
    employees,
  }
  return {
    from: (table) => ({
      select: () => ({
        data: tables[table],
        error: null,
        eq: (col, value) => ({
          data: tables[table].filter(
            (r) => (col === 'data->>employeeId' ? r.data.employeeId : r[col]) === value,
          ),
          error: null,
        }),
        in: (col, list) => ({ data: tables[table].filter((r) => list.includes(r[col])), error: null }),
      }),
      delete: () => ({
        in: (_col, list) => {
          deleted.push(...list)
          return { error: null }
        },
      }),
    }),
  }
}

function mockFcm(t, staleToken = '') {
  const sent = []
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).includes('oauth2.googleapis.com/token')) {
      return { ok: true, json: async () => ({ access_token: 'mock-access-token', expires_in: 3600 }) }
    }
    const { message } = JSON.parse(init.body)
    sent.push(message)
    if (message.token === staleToken) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }),
      }
    }
    return { ok: true, json: async () => ({ name: 'projects/test/messages/1' }) }
  })
  return sent
}

const KAVIYA = { localId: 'emp-uid', email: 'kaviya@genlab.in' }

test('a leave request alerts current admins with leave access and forgets dead devices', async (t) => {
  const deleted = []
  const sent = mockFcm(t, DEVICES[1].token)
  const res = await pushRequest(
    alertDb({ deleted }),
    KAVIYA,
    {
      action: 'notify-leave-submitted',
      requestId: 'req-1',
      employeeName: 'Kaviya',
      leaveType: 'Casual Leave',
      leavePeriod: 'single',
      leaveDate: '2026-12-24',
    },
    false,
    testEnv,
  )
  assert.deepEqual(sent.map((m) => m.token), [DEVICES[0].token, DEVICES[1].token])
  assert.equal(sent[0].notification.body, 'Kaviya applied for Casual Leave · 24 Dec')
  assert.equal(sent[0].data.url, '/leaves?request=req-1')
  assert.equal(res.sent, 1)
  assert.equal(res.cleaned, 1)
  assert.deepEqual(deleted, [DEVICES[1].token])
})

const movement = (data) => ({
  id: 'mov_1',
  data: {
    employeeName: 'Kaviya',
    purpose: 'Client Visit',
    destination: 'Kochi',
    outTime: '14:30',
    returnTime: '',
    createdBy: 'emp-uid',
    createdAt: Date.now(),
    ...data,
  },
})
const announce = (attendance, user = KAVIYA, extra = {}) =>
  pushRequest(
    alertDb({ attendance }),
    user,
    { action: 'notify-movement-logged', movementId: 'mov_1', ...extra },
    false,
    testEnv,
  )

test('a movement alerts current admins with movement access, using the saved entry', async (t) => {
  const sent = mockFcm(t)
  const res = await announce([movement()], KAVIYA, { employeeName: 'Fake', title: 'Fake' })
  assert.equal(res.sent, 2)
  assert.deepEqual(sent.map((m) => m.token), [DEVICES[0].token, DEVICES[1].token])
  assert.equal(sent[0].notification.title, 'Movement Register')
  assert.equal(sent[0].notification.body, 'Kaviya went out · Client Visit · Kochi · 2:30 PM')
  assert.equal(sent[0].data.url, '/movement?entry=mov_1')
})

test('a movement logged after returning shows both times', async (t) => {
  const sent = mockFcm(t)
  await announce([movement({ returnTime: '15:10' })])
  assert.equal(
    sent[0].notification.body,
    'Kaviya logged a movement · Client Visit · Kochi · 2:30 PM – 3:10 PM',
  )
})

test("nobody can announce someone else's, a missing or an old movement", async (t) => {
  const sent = mockFcm(t)
  await assert.rejects(announce([movement({ createdBy: 'other' })]), /not found/)
  await assert.rejects(announce([]), /not found/)
  await assert.rejects(announce([movement()], KAVIYA, { movementId: 'x' }), /Invalid/)
  const old = await announce([movement({ createdAt: Date.now() - 3600_000 })])
  assert.equal(old.skipped, 'old-entry')
  assert.equal(sent.length, 0)
})

const leave = (data) => ({
  id: 'req-1',
  employee_id: 'e1',
  leave_type: 'Casual Leave',
  leave_period: 'multiple',
  leave_date: '2026-12-30',
  end_date: '2027-01-01',
  status: 'approved',
  ...data,
})
const decide = (leaves, uid = 'admin-1') =>
  pushRequest(
    alertDb({ leaves }),
    { localId: uid, email: 'someone@genlab.in' },
    { action: 'notify-leave-decided', requestId: 'req-1' },
    false,
    testEnv,
  )

test('an approved or rejected leave alerts only that employee', async (t) => {
  const sent = mockFcm(t)
  await decide([leave()])
  await decide([leave({ status: 'rejected', end_date: null, leave_period: 'partial (first-half)' })])
  assert.deepEqual(sent.map((m) => m.token), Array(2).fill('emp-uid-token-0000000000000000'))
  assert.equal(sent[0].notification.title, 'Leave approved')
  assert.equal(sent[0].notification.body, 'Your Casual Leave for 30 Dec – 1 Jan was approved.')
  assert.equal(sent[0].data.url, '/employee-dashboard/leaves?request=req-1')
  assert.equal(sent[1].notification.body, 'Your Casual Leave for 30 Dec (Half day) was rejected.')
})

test('a leave decision needs an admin with leave access and a real decision', async (t) => {
  const sent = mockFcm(t)
  await assert.rejects(decide([leave()], 'emp-uid'), /Access denied/)
  await assert.rejects(decide([leave()], 'admin-3'), /Access denied/)
  await assert.rejects(decide([leave({ status: 'pending' })]), /no decision/)
  await assert.rejects(decide([]), /no decision/)
  assert.equal(sent.length, 0)
})

const STAFF = [
  { id: 'e1', data: { status: 'Active', organizationId: 'o1', organization: 'Genlab' } },
  { id: 'e2', data: { status: 'Active', organizationId: 'o2', organization: 'Mark 9' } },
]
const publish = (body = {}, { uid = 'admin-1', employees = STAFF } = {}) =>
  pushRequest(
    alertDb({ employees }),
    { localId: uid, email: 'someone@genlab.in' },
    {
      action: 'notify-announcement',
      announcementId: 'ann_1',
      title: 'Office closed',
      message: 'The office is closed\non Friday.',
      priority: 'normal',
      audience: 'all',
      audienceLabel: 'All employees',
      ...body,
    },
    false,
    testEnv,
  )
const EMP = 'emp-uid-token-0000000000000000'
const OTHER = 'other-uid-token-0000000000000000'

test('an announcement alerts every active employee, and no admins', async (t) => {
  const sent = mockFcm(t)
  await publish()
  assert.deepEqual(sent.map((m) => m.token), [EMP, OTHER])
  assert.equal(sent[0].notification.title, 'Office closed')
  assert.equal(sent[0].notification.body, 'The office is closed on Friday.')
  assert.equal(sent[0].data.url, '/employee-dashboard?announcement=ann_1')
})

test('an announcement for one company, or with an ex-employee, skips the others', async (t) => {
  const sent = mockFcm(t)
  await publish({ audience: 'org:o2', audienceLabel: 'Mark 9', priority: 'urgent' })
  assert.deepEqual(sent.map((m) => m.token), [OTHER])
  assert.equal(sent[0].notification.title, 'Urgent: Office closed')
  await publish({ audience: 'name:genlab', audienceLabel: 'Genlab', message: 'x'.repeat(500) })
  assert.deepEqual(sent.map((m) => m.token), [OTHER, EMP])
  assert.equal(sent[1].notification.body.length, 180)
  sent.length = 0
  await publish({}, {
    employees: [STAFF[0], { id: 'e2', data: { ...STAFF[1].data, status: 'Inactive' } }],
  })
  assert.deepEqual(sent.map((m) => m.token), [EMP])
})

test('only an admin with access to announcements can send one', async (t) => {
  const sent = mockFcm(t)
  await assert.rejects(publish({}, { uid: 'emp-uid' }), /Access denied/)
  await assert.rejects(publish({}, { uid: 'admin-3' }), /Access denied/)
  await assert.rejects(publish({ announcementId: 'x' }), /Invalid/)
  await assert.rejects(publish({ title: ' ' }), /title/)
  assert.equal(sent.length, 0)
})
