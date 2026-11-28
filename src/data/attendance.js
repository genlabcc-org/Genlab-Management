import { addDays, isWeekend, toISODate } from '../utils/date.js'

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

/** Small deterministic pseudo-random so the seed looks the same on every load. */
function seeded(n) {
  const x = Math.sin(n * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

const pad = (n) => String(n).padStart(2, '0')
const toTime = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** Builds ~2 weeks of believable attendance history for the seed employees. */
export function generateSeedAttendance(employees, days = 14) {
  const today = toISODate()
  const records = {}

  for (let offset = days; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset)
    if (isWeekend(date)) continue
    records[date] = {}

    employees.forEach((emp, index) => {
      if (emp.status === 'Inactive' || emp.joinDate > date) return
      const r = seeded(index * 31 + offset * 7)

      if (emp.status === 'On leave' && offset < 5) {
        records[date][emp.id] = { status: 'leave' }
        return
      }
      if (offset === 0 && r > 0.85) return // not marked yet today
      if (r < 0.06) {
        records[date][emp.id] = { status: 'absent' }
        return
      }
      if (r < 0.1) {
        records[date][emp.id] = { status: 'leave' }
        return
      }

      const checkInMin = 8 * 60 + 40 + Math.floor(seeded(index + offset * 13) * 50)
      const checkIn = toTime(checkInMin)
      const halfDay = r > 0.95
      const checkOut =
        offset === 0
          ? ''
          : toTime(halfDay ? checkInMin + 240 : 17 * 60 + 30 + Math.floor(seeded(index * offset) * 80))

      records[date][emp.id] = {
        status: halfDay ? 'half-day' : checkIn > LATE_AFTER ? 'late' : 'present',
        checkIn,
        checkOut,
      }
    })
  }
  return records
}
