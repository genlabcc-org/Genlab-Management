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

test('notify-leave-submitted sends FCM messages to admin tokens and removes unregistered tokens', async (t) => {
  const sentTokens = []
  let deletedTokens = []

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).includes('oauth2.googleapis.com/token')) {
      return { ok: true, json: async () => ({ access_token: 'mock-access-token', expires_in: 3600 }) }
    }
    const payload = JSON.parse(init.body)
    sentTokens.push(payload.message.token)
    if (payload.message.token === 'stale-token-00000000000000000000') {
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }),
      }
    }
    return { ok: true, json: async () => ({ name: 'projects/test/messages/1' }) }
  })

  const db = {
    from(table) {
      if (table === 'users') {
        return {
          select: () => ({
            eq: () => ({ data: [{ id: 'emp-uid', data: { role: 'employee', name: 'Kaviya' } }] }),
          }),
        }
      }
      return {
        select: () => ({
          eq: (col, val) => {
            assert.equal(col, 'role')
            assert.equal(val, 'admin')
            return {
              data: [
                { token: 'valid-token-00000000000000000000', user_id: 'admin-1' },
                { token: 'stale-token-00000000000000000000', user_id: 'admin-2' },
              ],
              error: null,
            }
          },
        }),
        delete: () => ({
          in: (_col, list) => {
            deletedTokens = list
            return { error: null }
          },
        }),
      }
    },
  }

  const res = await pushRequest(
    db,
    { localId: 'emp-uid', email: 'kaviya@genlab.in' },
    {
      action: 'notify-leave-submitted',
      employeeName: 'Kaviya',
      leaveType: 'Casual Leave',
      leavePeriod: 'single',
      leaveDate: '2026-12-24',
    },
    false,
    testEnv,
  )

  assert.equal(res.ok, true)
  assert.equal(res.sent, 1)
  assert.equal(res.cleaned, 1)
  assert.equal(sentTokens.length, 2)
  assert.deepEqual(deletedTokens, ['stale-token-00000000000000000000'])
})
