export const ATTENDANCE_STATUSES = [
  { id: 'present', label: 'Present', short: 'P', tone: 'success' },
  // The employee checked in or out by themselves, with a reason, instead of a scan.
  { id: 'on-duty', label: 'On duty', short: 'OD', tone: 'teal' },
  { id: 'late', label: 'Late', short: 'L', tone: 'warning' },
  { id: 'half-day', label: 'Half day', short: 'H', tone: 'info' },
  { id: 'leave', label: 'On leave', short: 'LV', tone: 'purple' },
  { id: 'absent', label: 'Absent', short: 'A', tone: 'danger' },
]

// Holidays are calendar rules, never selectable employee attendance records.
export const HOLIDAY = { id: 'holiday', label: 'Holiday', short: 'HOL', tone: 'primary' }
export const CALENDAR_STATUSES = [...ATTENDANCE_STATUSES, HOLIDAY]

/** Statuses that count as "in attendance" for the attendance rate. */
export const ATTENDED = ['present', 'on-duty', 'late', 'half-day']

export const statusMeta = (id) => ATTENDANCE_STATUSES.find((s) => s.id === id)
