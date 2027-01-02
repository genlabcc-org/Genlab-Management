import { ATTENDANCE_STATUSES, HOLIDAY, statusMeta } from '../constants/attendance.js'
import { isPermission, permissionText, resolveAttendanceCell } from './attendanceStatus.js'

export const PRESENT_GROUP = statusMeta('present')

/** What a day is counted into besides present, most important first. */
export const DAY_GROUPS = [
  statusMeta('absent'),
  ...ATTENDANCE_STATUSES.filter((s) => s.id !== 'absent' && s.id !== 'present'),
  HOLIDAY,
  { id: 'permission', label: 'Permission', short: 'PM', tone: 'info' },
  { id: 'request', label: 'Leave request', short: 'LR', tone: 'warning' },
]

const CELL_GROUP = { [HOLIDAY.short]: HOLIDAY.id, LV: 'leave', LR: 'request' }

/**
 * Everyone who had joined by the end of a 'YYYY-MM' month (ex-employees only when they have
 * attendance in it).
 */
export function employeesInMonth(employees, allRecords, month) {
  const monthEnd = `${month}-31`
  const withRecords = new Set(
    allRecords.filter((r) => r.date?.startsWith(month)).map((r) => r.employeeId),
  )
  return employees.filter(
    (emp) =>
      (emp.status !== 'Inactive' || withRecords.has(emp.id)) &&
      (!emp.joinDate || emp.joinDate <= monthEnd),
  )
}

/**
 * The people behind each count of one day: { absent: [{ emp, note }], late: [...], … }, keyed by
 * the ids in DAY_GROUPS and 'present'. Both indexes are keyed `${employeeId}_${iso}`.
 */
export function groupDay(employees, iso, { recordByEmpDate, leaveByEmpDate, holiday, today }) {
  const people = {}
  const add = (group, emp, note) => (people[group] ||= []).push({ emp, note })

  employees.forEach((emp) => {
    const key = `${emp.id}_${iso}`
    const leaveRequest = leaveByEmpDate.get(key) || null
    const cell = resolveAttendanceCell(emp, iso, {
      record: recordByEmpDate.get(key) || null,
      leaveRequest,
      holiday,
      today,
    })
    const group = cell.summaryStatus || CELL_GROUP[cell.label]
    if (group) add(group, emp, group === 'absent' ? '' : cell.title.split(' · ').slice(1).join(' · '))
    // Someone on permission usually works the rest of the day, so they are in both groups.
    if (isPermission(leaveRequest) && (cell.label === 'PM' || cell.summaryStatus)) {
      add('permission', emp, permissionText(leaveRequest))
    }
  })
  return people
}
