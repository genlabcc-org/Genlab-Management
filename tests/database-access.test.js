import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import process from 'node:process'
import test from 'node:test'
import { ensureDatabaseRole } from '../server/databaseRole.js'
import { savePunches, writePunchToSupabase } from '../server/hikvisionCloudSync.js'

const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const env = { FIREBASE_PROJECT_ID: 'p', FIREBASE_CLIENT_EMAIL: 'a@p.test', FIREBASE_PRIVATE_KEY: privateKey }

test('adds the database role once and keeps other claims', async (t) => {
  const updates = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 })
    if (String(url).endsWith(':lookup')) {
      return Response.json({ users: [{ localId: 'u1', customAttributes: '{"team":"x"}' }] })
    }
    updates.push(JSON.parse(options.body))
    return Response.json({})
  })
  assert.equal(await ensureDatabaseRole({ localId: 'u1', tokenRole: 'authenticated' }, env), false)
  assert.equal(await ensureDatabaseRole({ localId: 'u1', tokenRole: '' }, {}), false)
  assert.equal(updates.length, 0)
  assert.equal(await ensureDatabaseRole({ localId: 'u1', tokenRole: '' }, env), true)
  assert.deepEqual(updates, [{ localId: 'u1', customAttributes: '{"team":"x","role":"authenticated"}' }])
})

test('saving a scan uses the private key and re-merges when the record changed meanwhile', async (t) => {
  process.env.VITE_SUPABASE_URL = 'https://db.test'
  process.env.SUPABASE_SECRET_KEY = 'private'
  let row = { updated_at: '1', data: { status: 'present', source: 'DS-K1T320EFWX', checkIn: '09:00' } }
  let raced = false
  const keys = new Set()
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    keys.add(options.headers.apikey)
    if (String(url).includes('/employees')) {
      return Response.json([{ id: 'e1', code: 'GL-1', name: 'Person', device_person_id: '7' }])
    }
    if (options.method !== 'PATCH') return Response.json([row])
    if (!raced) {
      raced = true // someone types the times by hand just before this write lands
      row = { updated_at: '2', data: { status: 'present', source: 'manual', checkIn: '08:50', checkOut: '17:00', checkOutSource: 'manual' } }
    }
    return Response.json(String(url).includes(`updated_at=eq.${row.updated_at}`) ? [row] : [])
  })
  const [day] = await savePunches([{ employeeNo: '7', date: '2026-12-28', time: '18:00' }], 'test')
  assert.equal(day.changed, false)
  assert.equal(day.data.checkOut, '17:00')
  assert.deepEqual([...keys], ['private'])
})

test('scans the terminal stored long ago are accepted without touching the database', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json([]))
  const day = (age) => new Date(Date.now() - age * 86_400_000).toISOString().slice(0, 10)
  const scan = (age) => writePunchToSupabase({ employeeNo: '7', date: day(age), time: '09:00' })

  assert.equal((await scan(180)).skipped, true)
  assert.equal((await scan(9)).skipped, true)
  assert.equal(calls.mock.callCount(), 0)
  await scan(0)
  await scan(5)
  assert.equal(calls.mock.callCount(), 2)
})
