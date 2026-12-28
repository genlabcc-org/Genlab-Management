import { statusMeta } from '../constants/attendance.js'
import { formatTime12h } from './date.js'

const MAX_LEAVE_EXPAND_DAYS = 90
const APPROVED_LEAVE_STATUSES = new Set(['approved', 'accepted'])
const ACTIVE_LEAVE_STATUSES = new Set(['approved', 'accepted', 'pending'])

export function isSundayISO(iso) {
  if (!iso) return false
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return false
  return new Date(y, m - 1, d).getDay() === 0
}

function expandLeaveDates(startIso, endIso) {
  if (!startIso) return []
  const end = endIso && endIso >= startIso ? endIso : startIso
  const dates = []
  const cur = new Date(`${startIso}T00:00:00`)
  const last = new Date(`${end}T00:00:00`)
  if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) return []
  while (cur <= last && dates.length < MAX_LEAVE_EXPAND_DAYS) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, '0')
    const d = String(cur.getDate()).padStart(2, '0')
    dates.push(`${y}-${m}-${d}`)
    cur.setDate(cur.getDate() + 1)
  }
  return dates
}

/**
 * Indexes active leave requests (approved / accepted / pending) by `${employeeId}_${iso}`.
 * Rejected and withdrawn requests are ignored so they do not excuse an absence.
 * Approved requests take priority over pending ones on the same day.
 */
export function buildLeaveRequestIndex(leaves = []) {
  const map = new Map()
  leaves.forEach((req) => {
    if (!req?.employeeId || !req?.leaveDate) return
    const status = String(req.status || '').toLowerCase()
    if (!ACTIVE_LEAVE_STATUSES.has(status)) return

    const dates = expandLeaveDates(req.leaveDate, req.endDate)
    const isApproved = APPROVED_LEAVE_STATUSES.has(status)
    dates.forEach((iso) => {
      const key = `${req.employeeId}_${iso}`
      const existing = map.get(key)
      if (!existing || (isApproved && !APPROVED_LEAVE_STATUSES.has(String(existing.status || '').toLowerCase()))) {
        map.set(key, req)
      }
    })
  })
  return map
}

/**
 * Indexes permission / movement register entries by `${employeeId}_${iso}`.
 */
export function buildMovementIndex(movements = []) {
  const map = new Map()
  movements.forEach((mov) => {
    if (!mov?.employeeId || !mov?.date) return
    const key = `${mov.employeeId}_${mov.date}`
    if (!map.has(key)) map.set(key, mov)
  })
  return map
}

/** Cell for a leave request or logged permission, or null when the day has neither. */
function leaveOrPermissionCell(leaveRequest, movement) {
  if (leaveRequest) {
    const reqStatus = String(leaveRequest.status || '').toLowerCase()
    const leaveLabel = leaveRequest.leaveType || 'Leave'
    if (APPROVED_LEAVE_STATUSES.has(reqStatus)) {
      return {
        label: 'LV',
        tone: 'purple',
        title: `On leave · ${leaveLabel}`,
        summaryStatus: 'leave',
        derived: true,
      }
    }
    return {
      label: 'LR',
      tone: 'warning',
      title: `Leave requested (Pending) · ${leaveLabel}`,
      summaryStatus: null,
      derived: true,
    }
  }

  if (movement) {
    const timeRange = movement.outTime
      ? ` · ${formatTime12h(movement.outTime)}${movement.returnTime ? ` – ${formatTime12h(movement.returnTime)}` : ''}`
      : ''
    return {
      label: 'PM',
      tone: 'info',
      title: `Permission · ${movement.purpose || 'Movement'}${timeRange}`,
      summaryStatus: null,
      derived: true,
    }
  }

  return null
}

/**
 * Resolves what an employee's attendance cell should display for a single date.
 *
 * Rules:
 * 1. Explicit attendance record always wins (Present / Late / Half day / On leave / Absent).
 * 2. Before join date, after last working day, future dates, and Sundays are non-working/NA.
 *    Future dates still show a leave request or permission planned for them.
 * 3. Active leave request (approved or pending) prevents auto-marking Absent.
 * 4. Logged movement / permission for that day prevents auto-marking Absent.
 * 5. Otherwise (working day <= today with no attendance, no leave request, and no permission),
 *    the employee is marked Absent ('A').
 */
export function resolveAttendanceCell(
  emp,
  iso,
  { record = null, leaveRequest = null, movement = null, today = '', isSunday } = {},
) {
  const meta = statusMeta(record?.status)
  if (meta) {
    const times = record.checkIn
      ? ` · ${formatTime12h(record.checkIn)}${record.checkOut ? ` – ${formatTime12h(record.checkOut)}` : ''}`
      : ''
    return {
      label: meta.short,
      tone: meta.tone,
      title: `${meta.label}${times}`,
      summaryStatus: meta.id,
      derived: false,
    }
  }

  if (emp?.joinDate && iso < emp.joinDate) {
    return { label: 'NA', tone: 'na', title: 'Before joining', summaryStatus: null, derived: false }
  }

  if (emp?.status === 'Inactive') {
    if (emp.lastWorkingDay && iso > emp.lastWorkingDay) {
      return {
        label: 'NA',
        tone: 'na',
        title: 'After last working day',
        summaryStatus: null,
        derived: false,
      }
    }
    if (!emp.lastWorkingDay) {
      return { label: '–', tone: 'empty', title: 'Ex-employee', summaryStatus: null, derived: false }
    }
  }

  const sunday = typeof isSunday === 'boolean' ? isSunday : isSundayISO(iso)

  if (today && iso > today) {
    // Planned leave and permissions show ahead of time, but only count once the day arrives.
    const upcoming = sunday ? null : leaveOrPermissionCell(leaveRequest, movement)
    if (upcoming) return { ...upcoming, summaryStatus: null }
    return { label: '', tone: 'future', title: 'Upcoming', summaryStatus: null, derived: false }
  }

  if (sunday) {
    return { label: 'WO', tone: 'off', title: 'Weekly off', summaryStatus: null, derived: false }
  }

  const planned = leaveOrPermissionCell(leaveRequest, movement)
  if (planned) return planned

  return {
    label: 'A',
    tone: 'danger',
    title: 'Absent (no attendance, leave, or permission)',
    summaryStatus: 'absent',
    derived: true,
  }
}

/** Calendar pill ({ label, tone }) for a resolved day, or null when there is nothing to show. */
export function attendanceDayPill(resolved, iso) {
  const meta = statusMeta(resolved?.summaryStatus)
  if (meta) return { label: meta.label, tone: meta.tone }
  if (resolved?.label === 'WO' || (resolved?.label !== 'NA' && isSundayISO(iso))) {
    return { label: 'Week off', tone: 'neutral' }
  }
  if (resolved?.label === 'LV') return { label: 'On leave', tone: 'purple' }
  if (resolved?.label === 'LR') return { label: 'Leave req', tone: 'warning' }
  if (resolved?.label === 'PM') return { label: 'Permission', tone: 'info' }
  return null
}

/**
 * Months an attendance calendar may show, as { min, max } in 'YYYY-MM'. It starts at the
 * joining month and ends at the current month, or later when `dates` (leave, permissions and
 * records) reach further. `min` is '' when the joining date is not known.
 */
export function attendanceMonthRange(emp, today, dates = []) {
  const min = String(emp?.joinDate || '').slice(0, 7)
  const latest = dates.reduce((max, iso) => (iso > max ? iso : max), today).slice(0, 7)
  return { min, max: latest < min ? min : latest }
}

/** Keeps a 'YYYY-MM' month inside a range from attendanceMonthRange. */
export function clampMonth(month, { min, max }) {
  if (min && month < min) return min
  return month > max ? max : month
}

/** The 'YYYY-MM' month `delta` months away. */
export function shiftMonthKey(month, delta) {
  const [year, index] = month.split('-').map(Number)
  const date = new Date(year, index - 1 + delta, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
