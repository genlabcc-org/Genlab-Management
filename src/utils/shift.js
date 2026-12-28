/** Shift timings are stored as text, e.g. '09:00 AM - 06:00 PM' or 'Flexible'. */
const DEFAULT_SHIFT = '09:00 AM - 06:00 PM'
const GRACE_MINUTES = 15
const TIME = String.raw`(\d{1,2}):(\d{2})\s*(AM|PM)`
const SHIFT_PATTERN = new RegExp(String.raw`^\s*${TIME}\s*[-–]\s*${TIME}\s*$`, 'i')

const pad = (n) => String(n).padStart(2, '0')

function to24Hour(hour, minute, period) {
  return `${pad((Number(hour) % 12) + (period.toUpperCase() === 'PM' ? 12 : 0))}:${minute}`
}

/** { start, end } in 'HH:MM'. Both are '' for a flexible shift; 9 to 6 when none is set. */
export function shiftTimes(shiftTiming) {
  if (/^\s*flexible\s*$/i.test(shiftTiming || '')) return { start: '', end: '' }
  const match = SHIFT_PATTERN.exec(shiftTiming || '') || SHIFT_PATTERN.exec(DEFAULT_SHIFT)
  return {
    start: to24Hour(match[1], match[2], match[3]),
    end: to24Hour(match[4], match[5], match[6]),
  }
}

/** 'late' when the check-in is more than 15 minutes after the shift starts. */
export function checkInStatus(checkIn, shiftTiming) {
  const { start } = shiftTimes(shiftTiming)
  if (!start) return 'present'
  const [hour, minute] = start.split(':').map(Number)
  const limit = hour * 60 + minute + GRACE_MINUTES
  return checkIn > `${pad(Math.floor(limit / 60))}:${pad(limit % 60)}` ? 'late' : 'present'
}
