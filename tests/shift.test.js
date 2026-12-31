import assert from 'node:assert/strict'
import test from 'node:test'
import { groupPunches, mergeDevicePunches } from '../src/utils/devicePunches.js'
import { manualAttendance, manualTimes } from '../src/utils/manualAttendance.js'
import { checkInStatus, shiftTimes } from '../src/utils/shift.js'

const afternoon = '02:00 PM - 11:00 PM'

test('shift text becomes times, with 9 to 6 as the default', () => {
  assert.deepEqual(shiftTimes('09:30 AM - 06:30 PM'), { start: '09:30', end: '18:30' })
  assert.deepEqual(shiftTimes(afternoon), { start: '14:00', end: '23:00' })
  assert.deepEqual(shiftTimes('12:00 PM - 08:00 PM'), { start: '12:00', end: '20:00' })
  assert.deepEqual(shiftTimes('Flexible'), { start: '', end: '' })
  for (const none of ['', undefined, 'whatever']) assert.deepEqual(shiftTimes(none), { start: '09:00', end: '18:00' })
})

test('late means more than 15 minutes after the shift starts', () => {
  assert.equal(checkInStatus('09:15', ''), 'present')
  assert.equal(checkInStatus('09:16', ''), 'late')
  assert.equal(checkInStatus('14:15', afternoon), 'present')
  assert.equal(checkInStatus('14:16', afternoon), 'late')
  assert.equal(checkInStatus('09:46', '09:30 AM - 06:30 PM'), 'late')
  assert.equal(checkInStatus('13:00', 'Flexible'), 'present')
  const { groups } = groupPunches([{ date: '2026-12-28', time: '14:05' }], () => ({ id: 'e1', shiftTiming: afternoon }))
  assert.equal(mergeDevicePunches(null, groups[0]).status, 'present')
})

test('the edit window is empty for an absent day and only suggests a missing check-out', () => {
  const empty = { checkIn: '', checkOut: '' }
  assert.deepEqual(manualTimes(null, afternoon), empty)
  assert.deepEqual(manualTimes({ status: 'absent' }, ''), empty)
  assert.deepEqual(manualTimes({ status: 'leave', checkIn: '', checkOut: '' }, ''), empty)
  assert.deepEqual(manualTimes({ checkIn: '09:40' }, ''), { checkIn: '09:40', checkOut: '18:00' })
  assert.deepEqual(manualTimes({ checkIn: '09:40', checkOut: '17:00' }, ''), { checkIn: '09:40', checkOut: '17:00' })
  assert.deepEqual(manualTimes({ checkIn: '18:30' }, ''), { checkIn: '18:30', checkOut: '' })
  assert.deepEqual(manualTimes({ checkIn: '10:00' }, 'Flexible'), { checkIn: '10:00', checkOut: '' })
  // Today shows only a real check-out.
  const now = { checkIn: '09:10', checkOut: '' }
  assert.deepEqual(manualTimes({ checkIn: '09:10' }, '', true), now)
  assert.deepEqual(manualTimes({ checkIn: '09:10', checkOut: '18:00', checkOutSource: 'shift' }, '', true), now)
  assert.equal(manualTimes({ checkIn: '09:10', checkOut: '13:00', checkOutSource: 'device' }, '', true).checkOut, '13:00')
})

test('check-out is optional, but must be after check-in', () => {
  const save = (values) =>
    manualAttendance({ date: '2026-12-20', today: '2026-12-28', now: '11:00', checkIn: '09:00', checkOut: '18:00', ...values })
  assert.match(save({ checkIn: '' }).error, /check-in/)
  assert.match(save({ checkOut: '09:00' }).error, /later/)
  assert.equal(save({}).patch.checkOutSource, 'manual')
  const kept = save({ record: { checkOut: '18:00', checkOutSource: 'device' } })
  assert.equal('checkOutSource' in kept.patch, false)
})

test('a day saved without a check-out still gets the evening scan', () => {
  const record = { status: 'present', checkIn: '09:10', checkOut: '18:00', checkOutSource: 'shift', checkOutSetAt: '09:21' }
  const { patch } = manualAttendance({
    date: '2026-12-31', today: '2026-12-31', now: '10:30', checkIn: '09:10', checkOut: '', record,
  })
  const saved = { ...record, ...patch }
  assert.equal(saved.checkOut, '')
  assert.equal(saved.checkOutSource, '')
  assert.equal(mergeDevicePunches(saved, { times: ['09:10'] }), null)
  assert.deepEqual(mergeDevicePunches(saved, { times: ['09:10', '18:04'] }), { checkOut: '18:04', checkOutSource: 'device' })
})

test("today's expected check-out is replaced by the real scan, but not by morning scans", () => {
  const { patch } = manualAttendance({
    date: '2026-12-28', today: '2026-12-28', now: '11:00', checkIn: '09:00', checkOut: '18:00',
  })
  assert.equal(patch.checkOutSource, 'shift')
  assert.equal(mergeDevicePunches(patch, { times: ['09:40', '10:30'] }), null)
  assert.deepEqual(mergeDevicePunches(patch, { times: ['09:40', '17:20'] }), { checkOut: '17:20', checkOutSource: 'device' })
  const left = { ...patch, checkOut: '17:20', checkOutSource: 'device' }
  assert.equal(mergeDevicePunches(left, { times: ['09:40', '18:25'] }).checkOut, '18:25')
})
