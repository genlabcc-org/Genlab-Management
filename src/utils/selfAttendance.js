/** Employees' own check-in and check-out. Shared by the app and the server, which does the saving. */
import { ATTENDED } from '../constants/attendance.js'
import { formatTime12h } from './date.js'

export const REASON_MAX = 300

/** What an employee can do next today: { action: 'check-in' | 'check-out' | '', label }. */
export function selfPunchState(record) {
  if (record?.status && !ATTENDED.includes(record.status)) {
    return { action: '', label: record.status === 'leave' ? 'On leave today' : 'Marked absent today' }
  }
  if (!record?.checkIn) return { action: 'check-in', label: 'Manual check-in' }
  // A check-out from the device can still move later; one typed by a person is final.
  if (record.checkOut && ['self', 'manual'].includes(record.checkOutSource)) {
    return { action: '', label: `Checked out ${formatTime12h(record.checkOut)}` }
  }
  return { action: 'check-out', label: 'Manual check-out' }
}

/** Returns { error } or the { patch } to save. `now` is 'HH:MM' from the server's clock. */
export function selfPunch({ record, action, reason, now }) {
  const text = String(reason || '').trim()
  if (!text) return { error: 'Please enter a reason.' }
  if (text.length > REASON_MAX) return { error: `Keep the reason under ${REASON_MAX} characters.` }

  const next = selfPunchState(record)
  if (next.action !== action) {
    if (next.action === 'check-out') {
      return { error: `You are already checked in at ${formatTime12h(record.checkIn)}.` }
    }
    return { error: next.action ? 'You have not checked in today.' : `${next.label}. Ask HR to change it.` }
  }

  // Either one makes the day On duty. The source keeps device syncs from changing it back.
  const onDuty = { status: 'on-duty', source: 'on-duty' }
  if (action === 'check-in') return { patch: { ...onDuty, checkIn: now, checkInReason: text } }
  if (now <= record.checkIn) return { error: 'You just checked in. Try again in a minute.' }
  return {
    patch: {
      ...onDuty,
      checkOut: now,
      checkOutSource: 'self',
      checkOutSetAt: '',
      checkOutReason: text,
    },
  }
}
