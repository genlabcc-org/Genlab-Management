/**
 * Device scans → attendance records. Pure functions with no browser or Firebase
 * imports, so the web app and the cloud webhook apply exactly the same rules.
 */
import { ATTENDED, LATE_AFTER } from '../constants/attendance.js'

export const DEVICE_SOURCE = 'DS-K1T320EFWX'

export const punchKey = (punch) => `${punch.employeeNo}::${punch.date}::${punch.time}`

/**
 * Groups scans into one entry per employee per day.
 * `findEmployee(punch)` returns the matching employee or null.
 */
export function groupPunches(punches, findEmployee) {
  const groups = new Map()
  let matchedPunches = 0
  let latestMatched = null

  punches.forEach((punch) => {
    if (!punch?.date || !punch?.time) return
    const employee = findEmployee(punch)
    if (!employee) return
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
        times: [],
        checkIns: [],
        checkOuts: [],
        verifyMode,
      })
    }
    const group = groups.get(key)
    group.times.push(punch.time)
    group.verifyMode = verifyMode
    if (punch.attendanceStatus === 'checkIn') group.checkIns.push(punch.time)
    if (punch.attendanceStatus === 'checkOut') group.checkOuts.push(punch.time)
  })

  return { groups: [...groups.values()], matchedPunches, latestMatched }
}

/**
 * The fields to save for a day's scans, or null when nothing should change.
 *
 * Anything a person entered wins: for such records only the check-out can still come
 * from the device, and only while nobody has typed a check-out themselves.
 * (Records without a device source, including old ones with no source, count as manual.)
 */
export function mergeDevicePunches(existing, group) {
  const record = existing || {}
  const first = (list) => [...list].filter(Boolean).sort()[0] || ''
  const last = (list) => [...list].filter(Boolean).sort().at(-1) || ''

  if (record.status && record.source !== DEVICE_SOURCE) {
    if (!ATTENDED.includes(record.status)) return null
    const deviceOwnsCheckOut =
      record.checkOutSource === 'device' || (!record.checkOut && record.checkOutSource !== 'manual')
    if (!deviceOwnsCheckOut) return null
    const scans = group.checkOuts.length ? group.checkOuts : group.times
    const checkOut = last([...scans, record.checkOut])
    if (!checkOut || checkOut === record.checkOut || checkOut <= (record.checkIn || '')) return null
    return { checkOut, checkOutSource: 'device' }
  }

  const allTimes = [...group.times, record.checkIn, record.checkOut]
  const checkIn = first(group.checkIns.length ? [...group.checkIns, record.checkIn] : allTimes)
  let checkOut = group.checkOuts.length
    ? last([...group.checkOuts, record.checkOut])
    : last(allTimes)
  if (checkOut <= checkIn) checkOut = ''

  const status =
    record.status === 'half-day' ? 'half-day' : checkIn > LATE_AFTER ? 'late' : 'present'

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
