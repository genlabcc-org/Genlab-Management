import test from 'node:test'
import assert from 'node:assert/strict'
import { attendanceRequest, indiaNow } from '../server/attendanceApi.js'
import { groupDay } from '../src/utils/attendanceDay.js'
import { resolveAttendanceCell } from '../src/utils/attendanceStatus.js'
import { DEVICE_SOURCE, mergeDevicePunches } from '../src/utils/devicePunches.js'
import { manualAttendance } from '../src/utils/manualAttendance.js'
import { selfPunchState } from '../src/utils/selfAttendance.js'

const user = { localId: 'u1', email: 'Asha@genlab.in' }
const at = (now) => ({ today: '2026-12-30', now })
const ID = '2026-12-30_e1'

/** A small in-memory database. `onRead` runs after attendance is read, to act like a scan. */
function fakeDb({ record, account = {}, employee = {}, onRead } = {}) {
  const tables = {
    users: [{ id: 'u1', data: { employeeId: 'e1', email: 'asha@genlab.in', ...account } }],
    employees: [{ id: 'e1', email: 'asha@genlab.in', data: { name: 'Asha', ...employee } }],
    attendance: record ? [{ id: ID, data: record, updated_at: 'v1' }] : [],
  }
  const query = (table, change) => {
    const filters = []
    const rows = () => tables[table].filter((r) => filters.every(([k, v]) => r[k] === v))
    const api = {
      select: () => (change ? Promise.resolve({ data: apply() }) : api),
      eq: (key, value) => (filters.push([key, value]), api),
      maybeSingle: async () => {
        const row = rows()[0]
        const data = row ? structuredClone(row) : null
        if (table === 'attendance') onRead?.(tables)
        return { data, error: null }
      },
    }
    const apply = () => rows().map((row) => Object.assign(row, change))
    return api
  }
  return {
    saved: () => tables.attendance[0]?.data,
    from: (table) => ({
      select: () => query(table),
      update: (change) => query(table, change),
      insert: async (row) => {
        if (tables[table].some((r) => r.id === row.id)) return { error: { code: '23505' } }
        tables[table].push(row)
        return { error: null }
      },
    }),
  }
}

const punch = (db, action, reason, now) => attendanceRequest(db, user, { action, reason }, at(now))

test('an employee checks in and out with a reason, and the day is On duty', async () => {
  const db = fakeDb()
  assert.deepEqual(await punch(db, 'check-in', '  Client visit ', '09:40'), {
    ok: true,
    date: '2026-12-30',
    time: '09:40',
  })
  assert.equal(db.saved().status, 'on-duty')
  assert.equal(db.saved().checkIn, '09:40')
  assert.equal(db.saved().employeeId, 'e1')
  await punch(db, 'check-out', 'Finished at site', '17:30')
  assert.equal(db.saved().checkOut, '17:30')

  const cell = resolveAttendanceCell({ id: 'e1' }, '2026-12-30', { record: db.saved(), today: '2026-12-30' })
  assert.equal(cell.label, 'OD')
  assert.equal(cell.title, 'On duty · 9:40 AM – 5:30 PM · Client visit · Finished at site')
  assert.deepEqual(selfPunchState(db.saved()), { action: '', label: 'Checked out 5:30 PM' })
})

test('nothing is saved without a reason, twice, or in the wrong order', async () => {
  const db = fakeDb()
  await assert.rejects(punch(db, 'check-in', '   ', '09:40'), /enter a reason/)
  await assert.rejects(punch(db, 'check-out', 'x', '09:40'), /not checked in/)
  await assert.rejects(punch(db, 'delete', 'x', '09:40'), /Unknown/)
  assert.equal(db.saved(), undefined)
  await punch(db, 'check-in', 'Site', '09:40')
  await assert.rejects(punch(db, 'check-in', 'Site', '10:00'), /already checked in at 9:40 AM/)
  await assert.rejects(punch(db, 'check-out', 'Site', '09:40'), /minute/)
  await punch(db, 'check-out', 'Site', '12:00')
  await assert.rejects(punch(db, 'check-out', 'Site', '13:00'), /Checked out 12:00 PM/)
  assert.equal(db.saved().checkOut, '12:00')
})

test('only an active employee linked to this login can use it, from the joining date', async () => {
  const rejects = (options, message) =>
    assert.rejects(punch(fakeDb(options), 'check-in', 'Site', '09:40'), message)
  await rejects({ account: { employeeId: '' } }, /No employee profile/)
  await rejects({ account: { email: 'someone@genlab.in' } }, /No employee profile/)
  await rejects({ employee: { status: 'Inactive' } }, /not active/)
  await rejects({ employee: { joinDate: '2027-01-04' } }, /joining date/)
  await rejects({ record: { status: 'leave', source: 'leave-request' } }, /On leave today/)
})

test('a manual check-out after a scan makes the day On duty, and syncs do not undo it', async () => {
  const db = fakeDb({ record: { status: 'late', checkIn: '10:30', source: DEVICE_SOURCE } })
  await punch(db, 'check-out', 'Left from client site', '18:10')
  assert.equal(db.saved().status, 'on-duty')
  assert.equal(db.saved().checkIn, '10:30')
  assert.equal(db.saved().checkOut, '18:10')
  const resync = { times: ['10:30'], verifyMode: 'Face', shiftTiming: '' }
  assert.equal(mergeDevicePunches(db.saved(), resync), null)
  const later = { ...db.saved(), ...mergeDevicePunches(db.saved(), { ...resync, times: ['10:30', '19:00'] }) }
  assert.equal(later.checkOut, '19:00')
  const cell = resolveAttendanceCell({ id: 'e1' }, '2026-12-30', { record: later, today: '2026-12-30' })
  assert.equal(cell.title, 'On duty · 10:30 AM – 7:00 PM · Left from client site')
})

test('a scan saved at the same moment is not overwritten', async () => {
  let once = true
  const db = fakeDb({
    onRead: (tables) => {
      if (once) tables.attendance.push({ id: ID, data: { status: 'present', checkIn: '09:01', source: DEVICE_SOURCE }, updated_at: 'v1' })
      once = false
    },
  })
  await assert.rejects(punch(db, 'check-in', 'Site', '09:02'), /already checked in at 9:01 AM/)
  assert.equal(db.saved().checkIn, '09:01')
})

test('device scans keep an On duty check-in and only move the check-out later', () => {
  const day = { status: 'on-duty', source: 'on-duty', checkIn: '09:40' }
  const scan = (...times) => ({ times, verifyMode: 'Face', shiftTiming: '' })
  assert.equal(mergeDevicePunches(day, scan('09:10')), null)
  assert.deepEqual(mergeDevicePunches(day, scan('18:00')), { checkOut: '18:00', checkOutSource: 'device' })
  const out = { ...day, checkOut: '13:00', checkOutSource: 'self' }
  assert.equal(mergeDevicePunches(out, scan('12:00')), null)
  assert.deepEqual(mergeDevicePunches(out, scan('18:00')), { checkOut: '18:00', checkOutSource: 'device' })
})

test('an admin correcting the times keeps On duty, and the day page shows the reason', () => {
  const record = { status: 'on-duty', checkIn: '11:00', checkInReason: 'Client visit' }
  const { patch } = manualAttendance({
    date: '2026-12-29', checkIn: '10:30', checkOut: '18:00', record, today: '2026-12-30', now: '12:00',
  })
  assert.equal(patch.status, 'on-duty')
  const groups = groupDay([{ id: 'e1' }], '2026-12-29', {
    recordByEmpDate: new Map([['e1_2026-12-29', record]]),
    leaveByEmpDate: new Map(),
    today: '2026-12-30',
  })
  assert.equal(groups['on-duty'][0].note, '11:00 AM · Client visit')
})

test('the server uses the time in India', () => {
  assert.deepEqual(indiaNow(new Date('2026-12-29T18:35:00Z')), { today: '2026-12-30', now: '00:05' })
})
