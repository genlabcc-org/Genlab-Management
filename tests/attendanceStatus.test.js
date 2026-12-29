import test from 'node:test'
import assert from 'node:assert/strict'
import { groupDay } from '../src/utils/attendanceDay.js'
import {
  attendanceDayPill,
  attendanceMonthRange,
  buildLeaveRequestIndex,
  isPermission,
  clampMonth,
  resolveAttendanceCell,
  shiftMonthKey,
} from '../src/utils/attendanceStatus.js'

const emp = { id: 'emp-1', status: 'Active', joinDate: '2026-12-01' }
const today = '2026-12-22' // Tuesday

test('marks working day with no attendance, leave, or permission as Absent', () => {
  const cell = resolveAttendanceCell(emp, '2026-12-21', { today })
  assert.equal(cell.label, 'A')
  assert.equal(cell.tone, 'danger')
  assert.equal(cell.summaryStatus, 'absent')
  assert.equal(cell.derived, true)
})

test('explicit attendance record takes precedence over auto-absent', () => {
  const cell = resolveAttendanceCell(emp, '2026-12-22', {
    record: { status: 'present', checkIn: '09:05', checkOut: '18:00' },
    today,
  })
  assert.equal(cell.label, 'P')
  assert.equal(cell.summaryStatus, 'present')
  assert.equal(cell.derived, false)
})

test('approved and pending leave requests prevent auto-absent; rejected/withdrawn do not', () => {
  const leaves = buildLeaveRequestIndex([
    { employeeId: 'emp-1', leaveDate: '2026-12-15', endDate: '2026-12-16', leaveType: 'Sick Leave', status: 'approved' },
    { employeeId: 'emp-1', leaveDate: '2026-12-17', leaveType: 'Casual Leave', status: 'pending' },
    { employeeId: 'emp-1', leaveDate: '2026-12-18', leaveType: 'Casual Leave', status: 'rejected' },
    { employeeId: 'emp-1', leaveDate: '2026-12-19', leaveType: 'Casual Leave', status: 'withdrawn' },
  ])

  const approvedCell = resolveAttendanceCell(emp, '2026-12-16', {
    leaveRequest: leaves.get('emp-1_2026-12-16'),
    today,
  })
  assert.equal(approvedCell.label, 'LV')
  assert.equal(approvedCell.summaryStatus, 'leave')

  const pendingCell = resolveAttendanceCell(emp, '2026-12-17', {
    leaveRequest: leaves.get('emp-1_2026-12-17'),
    today,
  })
  assert.equal(pendingCell.label, 'LR')
  assert.equal(pendingCell.summaryStatus, null)

  const rejectedCell = resolveAttendanceCell(emp, '2026-12-18', {
    leaveRequest: leaves.get('emp-1_2026-12-18'),
    today,
  })
  assert.equal(rejectedCell.label, 'A')
  assert.equal(rejectedCell.summaryStatus, 'absent')

  const withdrawnCell = resolveAttendanceCell(emp, '2026-12-19', {
    leaveRequest: leaves.get('emp-1_2026-12-19'),
    today,
  })
  assert.equal(withdrawnCell.label, 'A')
})

const partial = { leavePeriod: 'partial (second-half)', leaveType: 'Casual Leave' }

test('an approved part-day leave request is a permission; a pending one is still a request', () => {
  const day = (leaveRequest, record) =>
    resolveAttendanceCell(emp, '2026-12-22', { leaveRequest, record, today })
  const cell = day({ ...partial, status: 'approved' })
  assert.equal(cell.label, 'PM')
  assert.equal(cell.title, 'Permission · Second half · Casual Leave')
  assert.equal(cell.summaryStatus, null)
  assert.equal(day({ ...partial, status: 'pending' }).label, 'LR')
  assert.equal(day({ ...partial, status: 'approved' }, { status: 'present' }).label, 'P')
  assert.equal(isPermission({ status: 'approved', leavePeriod: 'single' }), false)
  assert.equal(isPermission(null), false)
})

test('the movement register has no effect on attendance', () => {
  const movement = { purpose: 'Client Visit', outTime: '10:00' }
  assert.equal(resolveAttendanceCell(emp, '2026-12-22', { movement, today }).label, 'A')
})

test('a day lists permission from leave requests, also for someone who came to work', () => {
  const people = [emp, { ...emp, id: 'emp-2' }, { ...emp, id: 'emp-3' }]
  const iso = '2026-12-22'
  const groups = groupDay(people, iso, {
    recordByEmpDate: new Map([[`emp-1_${iso}`, { status: 'present' }]]),
    leaveByEmpDate: new Map([
      [`emp-1_${iso}`, { ...partial, status: 'approved' }],
      [`emp-2_${iso}`, { ...partial, status: 'approved' }],
    ]),
    today,
  })
  const ids = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.map((p) => p.emp.id)]))
  assert.deepEqual(ids, { present: ['emp-1'], permission: ['emp-1', 'emp-2'], absent: ['emp-3'] })
  assert.equal(groups.permission[0].note, 'Second half · Casual Leave')
})

test('does not mark Sundays, future dates, before-joining dates, or ex-employees after last working day as Absent', () => {
  assert.equal(resolveAttendanceCell(emp, '2026-12-20', { today }).label, 'WO') // Sunday
  assert.equal(resolveAttendanceCell(emp, '2026-12-23', { today }).label, '') // Future
  assert.equal(resolveAttendanceCell(emp, '2026-11-30', { today }).label, 'NA') // Before join

  const exEmp = { id: 'emp-2', status: 'Inactive', joinDate: '2026-01-01', lastWorkingDay: '2026-12-10' }
  assert.equal(resolveAttendanceCell(exEmp, '2026-12-11', { today }).label, 'NA')
  assert.equal(resolveAttendanceCell(exEmp, '2026-12-09', { today }).label, 'A')
})

test('calendar pills cover absent, leave, leave request, permission and week off', () => {
  const pillFor = (iso, options = {}) =>
    attendanceDayPill(resolveAttendanceCell(emp, iso, { today, ...options }), iso)

  assert.deepEqual(pillFor('2026-12-21'), { label: 'Absent', tone: 'danger' })
  assert.deepEqual(pillFor('2026-12-21', { record: { status: 'late' } }), { label: 'Late', tone: 'warning' })
  assert.deepEqual(pillFor('2026-12-21', { leaveRequest: { status: 'approved' } }), { label: 'On leave', tone: 'purple' })
  assert.deepEqual(pillFor('2026-12-21', { leaveRequest: { status: 'pending' } }), { label: 'Leave req', tone: 'warning' })
  assert.deepEqual(pillFor('2026-12-21', { leaveRequest: { ...partial, status: 'approved' } }), { label: 'Permission', tone: 'info' })
  assert.deepEqual(pillFor('2026-12-20'), { label: 'Week off', tone: 'neutral' })
  assert.equal(pillFor('2026-12-23'), null)
  assert.equal(pillFor('2026-11-30'), null)
})

test('leave rows without an employee id are only indexed once the id is attached', () => {
  const rows = [{ employeeId: '', leaveDate: '2026-12-21', endDate: '2026-12-22', status: 'approved' }]
  assert.equal(buildLeaveRequestIndex(rows).size, 0)
  const index = buildLeaveRequestIndex(rows.map((row) => ({ ...row, employeeId: emp.id })))
  assert.deepEqual([...index.keys()], ['emp-1_2026-12-21', 'emp-1_2026-12-22'])
})

test('future days show planned leave and permission without counting them yet', () => {
  const future = (iso, options) => resolveAttendanceCell(emp, iso, { today, ...options })
  const approved = future('2027-01-05', { leaveRequest: { status: 'approved', leaveType: 'Sick' } })
  assert.deepEqual(attendanceDayPill(approved, '2027-01-05'), { label: 'On leave', tone: 'purple' })
  assert.equal(approved.summaryStatus, null)
  assert.equal(future('2027-01-05', { leaveRequest: { status: 'pending' } }).label, 'LR')
  assert.equal(future('2027-01-05', { leaveRequest: { ...partial, status: 'approved' } }).label, 'PM')
  assert.equal(future('2027-01-03', { leaveRequest: { status: 'approved' } }).label, '') // Sunday
  assert.equal(future('2027-01-05').label, '')
})

test('calendar months run from joining to now, or to the last planned day', () => {
  assert.deepEqual(attendanceMonthRange({ joinDate: '2026-09-14' }, today), { min: '2026-09', max: '2026-12' })
  assert.deepEqual(attendanceMonthRange({ joinDate: '2026-09-14' }, today, ['2027-02-03', '2026-10-01']), {
    min: '2026-09',
    max: '2027-02',
  })
  assert.deepEqual(attendanceMonthRange({ joinDate: '2027-01-10' }, today), { min: '2027-01', max: '2027-01' })
  assert.deepEqual(attendanceMonthRange({}, today), { min: '', max: '2026-12' })

  const range = { min: '2026-09', max: '2027-02' }
  assert.equal(clampMonth('2026-06', range), '2026-09')
  assert.equal(clampMonth('2027-05', range), '2027-02')
  assert.equal(clampMonth('2026-12', range), '2026-12')
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01')
  assert.equal(shiftMonthKey('2027-01', -1), '2026-12')
})
