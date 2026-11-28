export const ATTENDANCE_STATUSES = [
  { id: 'present', label: 'Present', short: 'P', tone: 'success' },
  { id: 'late', label: 'Late', short: 'L', tone: 'warning' },
  { id: 'half-day', label: 'Half day', short: 'H', tone: 'info' },
  { id: 'leave', label: 'On leave', short: 'LV', tone: 'purple' },
  { id: 'absent', label: 'Absent', short: 'A', tone: 'danger' },
]

/** Statuses that count as "in attendance" for the attendance rate. */
export const ATTENDED = ['present', 'late', 'half-day']

export const SHIFT_START = '09:00'
export const LATE_AFTER = '09:15'

export const statusMeta = (id) => ATTENDANCE_STATUSES.find((s) => s.id === id)
