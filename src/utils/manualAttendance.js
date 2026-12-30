import { checkInStatus, shiftTimes } from './shift.js'

/**
 * Times to show when an admin opens a day. A day without a check-in (absent or on leave) opens
 * empty. When only the check-out is missing, the end of the employee's shift is suggested.
 */
export function manualTimes(record, shiftTiming) {
  const checkIn = record?.checkIn || ''
  if (!checkIn) return { checkIn: '', checkOut: '' }
  const { end } = shiftTimes(shiftTiming)
  return { checkIn, checkOut: record.checkOut || (end > checkIn ? end : '') }
}

/**
 * Checks the times an admin entered. Returns { error } or the { patch } to save.
 * `today` is 'YYYY-MM-DD' and `now` is 'HH:MM'.
 */
export function manualAttendance({ date, checkIn, checkOut, record, shiftTiming, today, now }) {
  if (!checkIn) return { error: 'Please select a check-in time.' }
  if (!checkOut) return { error: 'Please select a check-out time.' }
  if (checkOut <= checkIn) return { error: 'Check-out must be later than check-in.' }

  // A check-out later than now is only the expected one: the real scan replaces it.
  const expected = date === today && checkOut > now
  const checkOutChanged = checkOut !== (record?.checkOut || '')
  return {
    patch: {
      // Correcting the times keeps the employee's own entry as On duty.
      status: record?.status === 'on-duty' ? 'on-duty' : checkInStatus(checkIn, shiftTiming),
      checkIn,
      checkOut,
      ...(checkOutChanged
        ? { checkOutSource: expected ? 'shift' : 'manual', checkOutSetAt: expected ? now : '' }
        : {}),
      source: 'manual',
    },
  }
}
