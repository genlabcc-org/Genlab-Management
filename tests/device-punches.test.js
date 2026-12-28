import assert from 'node:assert/strict'
import test from 'node:test'
import { DEVICE_SOURCE, groupPunches, mergeDevicePunches } from '../src/utils/devicePunches.js'

const employee = { id: 'e1', name: 'Person', code: 'GL-001' }
const scans = (...times) =>
  groupPunches(times.map((time) => ({ employeeNo: '1', date: '2026-12-28', time })), () => employee).groups[0]

test('a day keeps only its first and last scan, in any order', () => {
  const saved = mergeDevicePunches(null, scans('13:05', '18:10', '09:02', '13:40'))
  assert.equal(saved.checkIn, '09:02')
  assert.equal(saved.checkOut, '18:10')
  assert.equal(saved.status, 'present')
})

test('one scan is a check-in only; later scans move the check-out', () => {
  const morning = mergeDevicePunches(null, scans('09:30'))
  assert.equal(morning.checkIn, '09:30')
  assert.equal(morning.checkOut, undefined)
  assert.equal(morning.status, 'late')

  const evening = mergeDevicePunches(morning, scans('18:00'))
  assert.equal(evening.checkIn, '09:30')
  assert.equal(evening.checkOut, '18:00')
  assert.equal(mergeDevicePunches({ ...morning, ...evening }, scans('09:30', '18:00')), null)
})

test('times typed by a person are never replaced', () => {
  const manual = { status: 'present', source: 'manual', checkIn: '09:00', checkOut: '17:00', checkOutSource: 'manual' }
  assert.equal(mergeDevicePunches(manual, scans('08:30', '19:00')), null)
  assert.equal(mergeDevicePunches({ status: 'leave', source: 'leave-request' }, scans('09:00')), null)
  assert.notEqual(manual.source, DEVICE_SOURCE)
})

test('attendance starts on the joining date', () => {
  const joined = { ...employee, joinDate: '2026-12-10' }
  const punch = (date) => ({ employeeNo: '1', date, time: '09:00' })
  const { groups, matchedPunches } = groupPunches(
    [punch('2026-06-23'), punch('2026-12-09'), punch('2026-12-10'), punch('2026-12-11')],
    () => joined,
  )
  assert.deepEqual(groups.map((group) => group.date), ['2026-12-10', '2026-12-11'])
  assert.equal(matchedPunches, 2)
  assert.equal(groupPunches([punch('2026-06-23')], () => ({ ...employee, joinDate: '' })).groups.length, 1)
})
