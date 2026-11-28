const pad = (n) => String(n).padStart(2, '0')

/** Local date → 'YYYY-MM-DD' (no timezone shift). */
export function toISODate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function fromISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso, days) {
  const date = fromISODate(iso)
  date.setDate(date.getDate() + days)
  return toISODate(date)
}

export function isWeekend(iso) {
  const day = fromISODate(iso).getDay()
  return day === 0 || day === 6
}

export function formatDate(iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '—'
  return fromISODate(iso).toLocaleDateString('en-GB', options)
}

export function formatLongDate(iso) {
  return formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function currentTime() {
  const now = new Date()
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/** Minutes between two 'HH:MM' strings, or null if incomplete/invalid. */
export function minutesBetween(start, end) {
  if (!start || !end) return null
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  const diff = eh * 60 + em - (sh * 60 + sm)
  return diff > 0 ? diff : null
}

export function formatDuration(minutes) {
  if (minutes == null) return '—'
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`
}

/** Friendly label for a due date: Overdue · Today · Tomorrow · weekday · date. */
export function dueLabel(iso) {
  if (!iso) return { label: 'No due date', overdue: false }
  const today = toISODate()
  if (iso < today) return { label: `Overdue · ${formatDate(iso, { day: 'numeric', month: 'short' })}`, overdue: true }
  if (iso === today) return { label: 'Today', overdue: false }
  if (iso === addDays(today, 1)) return { label: 'Tomorrow', overdue: false }
  if (iso <= addDays(today, 6)) return { label: formatDate(iso, { weekday: 'long' }), overdue: false }
  return { label: formatDate(iso, { day: 'numeric', month: 'short' }), overdue: false }
}
