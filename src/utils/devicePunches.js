/**
 * Device scans → attendance records. Pure functions with no browser or Firebase
 * imports, so the web app and the cloud webhook apply exactly the same rules.
 */
import { ATTENDED } from '../constants/attendance.js'
import { checkInStatus } from './shift.js'

export const DEVICE_SOURCE = 'DS-K1T320EFWX'

/**
 * Groups scans into one entry per employee per day.
 * `findEmployee(punch)` returns the matching employee or null.
 * Attendance starts on the joining date: earlier scans are ignored.
 */
export function groupPunches(punches, findEmployee) {
  const groups = new Map()
  let matchedPunches = 0
  let latestMatched = null

  punches.forEach((punch) => {
    if (!punch?.date || !punch?.time) return
    const employee = findEmployee(punch)
    if (!employee) return
    if (employee.joinDate && punch.date < employee.joinDate) return
    matchedPunches += 1

    const verifyMode = punch.verifyMode || 'Face'
    if (
      !latestMatched ||
      `${punch.date}T${punch.time}` >= `${latestMatched.date}T${latestMatched.time}`
    ) {
      latestMatched = {
        employeeId: employee.id,
        employeeName: employee.name,
        employeeCode: employee.code,
        date: punch.date,
        time: punch.time,
        verifyMode,
      }
    }

    const key = `${punch.date}::${employee.id}`
    if (!groups.has(key)) {
      groups.set(key, {
        date: punch.date,
        employeeId: employee.id,
        shiftTiming: employee.shiftTiming || '',
        times: [],
        verifyMode,
      })
    }
    const group = groups.get(key)
    group.times.push(punch.time)
    group.verifyMode = verifyMode
  })

  return { groups: [...groups.values()], matchedPunches, latestMatched }
}

/**
 * The fields to save for a day's scans, or null when nothing should change.
 * The first scan of the day is the check-in and the last is the check-out; scans in between
 * are not stored.
 *
 * Anything a person entered wins: for such records only the check-out can still come
 * from the device, and only while nobody has typed a check-out themselves.
 * An employee's own check-out moves later when they scan again after it.
 * (Records without a device source, including old ones with no source, count as manual.)
 */
export function mergeDevicePunches(existing, group) {
  const record = existing || {}
  const first = (list) => [...list].filter(Boolean).sort()[0] || ''
  const last = (list) => [...list].filter(Boolean).sort().at(-1) || ''

  if (record.status && record.source !== DEVICE_SOURCE) {
    if (!ATTENDED.includes(record.status)) return null
    if (record.checkOutSource === 'shift') {
      // The saved check-out was still ahead when it was entered: a scan after that is the real one.
      const real = last(group.times.filter((time) => time > (record.checkOutSetAt || '')))
      return real > (record.checkIn || '') ? { checkOut: real, checkOutSource: 'device' } : null
    }
    const deviceOwnsCheckOut =
      ['device', 'self'].includes(record.checkOutSource) ||
      (!record.checkOut && record.checkOutSource !== 'manual')
    if (!deviceOwnsCheckOut) return null
    const checkOut = last([...group.times, record.checkOut])
    if (!checkOut || checkOut === record.checkOut || checkOut <= (record.checkIn || '')) return null
    return { checkOut, checkOutSource: 'device' }
  }

  const allTimes = [...group.times, record.checkIn, record.checkOut]
  const checkIn = first(allTimes)
  let checkOut = last(allTimes)
  if (checkOut <= checkIn) checkOut = ''

  const status =
    record.status === 'half-day' ? 'half-day' : checkInStatus(checkIn, group.shiftTiming)

  const unchanged =
    record.status === status &&
    record.checkIn === checkIn &&
    (record.checkOut || '') === checkOut
  if (unchanged) return null

  return {
    status,
    checkIn,
    verifyMode: group.verifyMode,
    source: DEVICE_SOURCE,
    ...(checkOut ? { checkOut, checkOutSource: 'device' } : {}),
  }
}
