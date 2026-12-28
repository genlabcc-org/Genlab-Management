import { checkInStatus, shiftTimes } from './shift.js'

/** Times to show when an admin opens a day: what is saved, then the employee's shift. */
export function manualTimes(record, shiftTiming) {
  const { start, end } = shiftTimes(shiftTiming)
  const checkIn = record?.checkIn || start
  return { checkIn, checkOut: record?.checkOut || (end > checkIn ? end : '') }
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
      status: checkInStatus(checkIn, shiftTiming),
      checkIn,
      checkOut,
      ...(checkOutChanged
        ? { checkOutSource: expected ? 'shift' : 'manual', checkOutSetAt: expected ? now : '' }
        : {}),
      source: 'manual',
    },
  }
}
