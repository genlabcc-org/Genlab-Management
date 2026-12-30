import { mergeDevicePunches } from '../../utils/devicePunches.js'
import { authenticatedPost } from '../authenticatedPost.js'
import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
import {
  TABLES,
  assertOk,
  mergeRow,
  notifyTable,
  subscribeTable,
  updatedStamp,
} from './supabaseDb.js'

/** One row per employee per day: id = '{date}_{employeeId}'. */
const attendanceId = (date, employeeId) => `${date}_${employeeId}`

export function subscribeAttendanceByDate(date, onData, onError) {
  return subscribeTable(TABLES.attendance, {
    filter: { column: 'date', value: date },
    onData,
    onError,
  })
}

export function subscribeAttendanceByEmployee(employeeId, onData, onError) {
  return subscribeTable(TABLES.attendance, {
    filter: { column: 'employee_id', value: employeeId },
    onData,
    onError,
  })
}

export function subscribeAllAttendance(onData, onError) {
  return subscribeTable(TABLES.attendance, {
    onData: (rows) =>
      onData(
        rows.filter((r) => r.recordType !== 'movement' && !String(r.id || '').startsWith('mov_')),
      ),
    onError,
  })
}

/**
 * Creates or merges one day's record. Only the fields in `patch` change,
 * so saving a check-out time never wipes the stored check-in.
 */
export async function saveAttendance(date, employeeId, patch) {
  await mergeRow(
    TABLES.attendance,
    attendanceId(date, employeeId),
    (current) => ({ ...(current || {}), ...patch, date, employeeId, ...updatedStamp() }),
    { insertColumns: { date, employee_id: employeeId } },
  )
  notifyTable(TABLES.attendance)
  if (patch?.source === 'manual') {
    logActivity({
      action: 'Updated manual attendance',
      module: 'Attendance',
      target: date,
      details: [
        patch.status ? `Status: ${patch.status}` : '',
        patch.checkIn ? `In ${patch.checkIn}` : '',
        patch.checkOut ? `Out ${patch.checkOut}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }
}

/** Checks the signed-in employee in or out for today. The server sets the time. */
export async function checkMyself(action, reason) {
  const result = await authenticatedPost('/api/attendance', { action, reason })
  notifyTable(TABLES.attendance)
  logActivity({
    action: action === 'check-in' ? 'Checked in manually' : 'Checked out manually',
    module: 'Attendance',
    target: result.date,
    details: [result.time, reason].join(' · '),
  })
  return result
}

export async function clearAttendance(date, employeeId) {
  const id = attendanceId(date, employeeId)
  assertOk(await supabase.from(TABLES.attendance).delete().eq('id', id))
  notifyTable(TABLES.attendance)
  logActivity({
    action: 'Cleared attendance',
    module: 'Attendance',
    target: date,
    tone: 'warning',
  })
}

/** Removes an attendance row only if it was auto-created by an approved leave request. */
export async function clearLeaveAttendance(date, employeeId) {
  const id = attendanceId(date, employeeId)
  const existing = assertOk(
    await supabase.from(TABLES.attendance).select('data').eq('id', id).maybeSingle(),
  )
  if (!existing || existing.data?.source !== 'leave-request') return
  assertOk(await supabase.from(TABLES.attendance).delete().eq('id', id))
  notifyTable(TABLES.attendance)
}

/** Runs `task` over `items` with at most `limit` running at once. */
async function forEachLimited(items, limit, task) {
  let index = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index]
      index += 1
      await task(item)
    }
  })
  await Promise.all(workers)
}

/** Saves records for one day. entries: [{ employeeId, patch }] */
export async function saveAttendanceBatch(date, entries) {
  if (!entries?.length) return
  await forEachLimited(entries, 6, ({ employeeId, patch }) =>
    mergeRow(
      TABLES.attendance,
      attendanceId(date, employeeId),
      (current) => ({ ...(current || {}), ...patch, date, employeeId, ...updatedStamp() }),
      { insertColumns: { date, employee_id: employeeId } },
    ),
  )
  notifyTable(TABLES.attendance)
}

/** Above this many day records, saved rows are compared in bulk before writing. */
const BULK_CHECK_MIN = 20
const BULK_PAGE_SIZE = 1000

/** Drops days that are already up to date, so a full sync only touches what changed. */
async function groupsNeedingSave(groups) {
  const dates = groups.map((group) => group.date).sort()
  const saved = new Map()
  for (let from = 0; ; from += BULK_PAGE_SIZE) {
    const rows = assertOk(
      await supabase
        .from(TABLES.attendance)
        .select('id, data')
        .gte('date', dates[0])
        .lte('date', dates.at(-1))
        .order('id')
        .range(from, from + BULK_PAGE_SIZE - 1),
    )
    rows.forEach((row) => saved.set(row.id, row.data))
    if (rows.length < BULK_PAGE_SIZE) break
  }
  return groups.filter((group) =>
    mergeDevicePunches(saved.get(attendanceId(group.date, group.employeeId)) || null, group),
  )
}

/**
 * Merges device scans into attendance (see mergeDevicePunches for the rules).
 * Each record is re-checked right before writing, so a manual edit made at the same
 * moment is never overwritten. Rejects if a save fails. Returns count of changed records.
 */
export async function saveDevicePunches(groups) {
  let changed = 0
  const pending = groups.length > BULK_CHECK_MIN ? await groupsNeedingSave(groups) : groups
  await forEachLimited(pending, 6, async (group) => {
    const result = await mergeRow(
      TABLES.attendance,
      attendanceId(group.date, group.employeeId),
      (current) => {
        const patch = mergeDevicePunches(current ? { ...current } : null, group)
        if (!patch) return null
        return {
          ...(current || {}),
          ...patch,
          date: group.date,
          employeeId: group.employeeId,
          ...updatedStamp(),
        }
      },
      { insertColumns: { date: group.date, employee_id: group.employeeId } },
    )
    if (result.changed) changed += 1
  })
  if (changed > 0) notifyTable(TABLES.attendance)
  return changed
}
