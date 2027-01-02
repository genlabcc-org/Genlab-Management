import { ATTENDED, HOLIDAY, statusMeta } from '../constants/attendance.js'
import { formatTime12h, toISODate } from './date.js'

const MAX_LEAVE_EXPAND_DAYS = 90
const APPROVED_LEAVE_STATUSES = new Set(['approved', 'accepted'])
const ACTIVE_LEAVE_STATUSES = new Set(['approved', 'accepted', 'pending'])

export function isSundayISO(iso) {
  if (!iso) return false
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return false
  return new Date(y, m - 1, d).getDay() === 0
}

// Sundays recur locally. A named holiday on Sunday takes precedence for display.
export function holidayForDate(iso, saved, isSunday = isSundayISO(iso)) {
  return saved || (isSunday ? { date: iso, name: 'Sunday', type: 'weekly' } : null)
}

export function holidaysForYear(year, holidays) {
  const dates = new Map()
  const day = new Date(year, 0, 1)
  day.setDate(1 + (7 - day.getDay()) % 7)
  while (day.getFullYear() === year) {
    const iso = toISODate(day)
    dates.set(iso, holidayForDate(iso, null, true))
    day.setDate(day.getDate() + 7)
  }
  for (const holiday of holidays) {
    if (holiday.date.startsWith(`${year}-`)) dates.set(holiday.date, holiday)
  }
  return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date))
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

/** A permission is an approved part-day ("Partial") leave request. */
export function isPermission(leaveRequest) {
  return (
    APPROVED_LEAVE_STATUSES.has(String(leaveRequest?.status || '').toLowerCase()) &&
    String(leaveRequest.leavePeriod || '').startsWith('partial')
  )
}

/** "First half · Casual Leave" */
export function permissionText(leaveRequest) {
  const half = String(leaveRequest.leavePeriod).includes('second') ? 'Second half' : 'First half'
  return `${half} · ${leaveRequest.leaveType || 'Leave'}`
}

/** Why an employee checked in or out by themselves, or ''. */
export function manualReason(record) {
  if (record?.status !== 'on-duty') return ''
  return [record.checkInReason, record.checkOutReason]
    .filter(Boolean)
    .join(' · ')
}

/** Cell for a day with an active leave request, or null without one. */
function leaveCell(leaveRequest) {
  if (!leaveRequest) return null
  if (isPermission(leaveRequest)) {
    return {
      label: 'PM',
      tone: 'info',
      title: `Permission · ${permissionText(leaveRequest)}`,
      summaryStatus: null,
      derived: true,
    }
  }
  const leaveLabel = leaveRequest.leaveType || 'Leave'
  if (APPROVED_LEAVE_STATUSES.has(String(leaveRequest.status || '').toLowerCase())) {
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

/**
 * Resolves what an employee's attendance cell should display for a single date.
 *
 * Rules:
 * 1. Keep worked attendance. A holiday replaces absence or leave without changing the record.
 * 2. Outside employment dates show NA. Holidays are visible even on Sundays and future dates.
 *    Future dates still show a leave request planned for them.
 * 3. Active leave request (approved or pending) prevents auto-marking Absent.
 * 4. An approved part-day leave request shows as Permission.
 * 5. Otherwise (working day <= today with no attendance and no leave request), the employee is
 *    marked Absent ('A'). The Movement Register has no effect on attendance.
 */
export function resolveAttendanceCell(
  emp,
  iso,
  { record = null, leaveRequest = null, holiday: savedHoliday, today = '', isSunday } = {},
) {
  const holiday = holidayForDate(iso, savedHoliday, isSunday)
  const meta = statusMeta(record?.status)
  if (meta && (!holiday || ATTENDED.includes(meta.id))) {
    const times = record.checkIn
      ? ` · ${formatTime12h(record.checkIn)}${record.checkOut ? ` – ${formatTime12h(record.checkOut)}` : ''}`
      : ''
    const reason = manualReason(record)
    return {
      label: meta.short,
      holidayName: holiday?.name,
      tone: meta.tone,
      title: `${meta.label}${times}${holiday ? ` · Holiday · ${holiday.name}` : ''}${reason ? ` · ${reason}` : ''}`,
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

  if (holiday) {
    return {
      label: HOLIDAY.short,
      holidayName: holiday.name,
      tone: HOLIDAY.tone,
      title: `Holiday · ${holiday.name}`,
      summaryStatus: null,
      derived: true,
    }
  }

  if (today && iso > today) {
    // Planned leave shows ahead of time, but only counts once the day arrives.
    const upcoming = leaveCell(leaveRequest)
    if (upcoming) return { ...upcoming, summaryStatus: null }
    return { label: '', tone: 'future', title: 'Upcoming', summaryStatus: null, derived: false }
  }

  const planned = leaveCell(leaveRequest)
  if (planned) return planned

  return {
    label: 'A',
    tone: 'danger',
    title: 'Absent (no attendance or leave request)',
    summaryStatus: 'absent',
    derived: true,
  }
}

/** Calendar pill ({ label, tone }) for a resolved day, or null when there is nothing to show. */
export function attendanceDayPill(resolved) {
  const meta = statusMeta(resolved?.summaryStatus)
  if (meta) return { label: meta.label, tone: meta.tone }
  if (resolved?.label === HOLIDAY.short) return { label: HOLIDAY.label, tone: HOLIDAY.tone }
  if (resolved?.label === 'LV') return { label: 'On leave', tone: 'purple' }
  if (resolved?.label === 'LR') return { label: 'Leave req', tone: 'warning' }
  if (resolved?.label === 'PM') return { label: 'Permission', tone: 'info' }
  return null
}

/**
 * Months an attendance calendar may show, as { min, max } in 'YYYY-MM'. It starts at the
 * joining month and ends at the current month, or later when `dates` (leave, holidays and records)
 * reach further. `min` is '' when the joining date is not known.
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
