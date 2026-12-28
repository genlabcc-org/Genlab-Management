import { notifyAdminsMovementLogged } from '../pushNotifications.js'
import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

const MOVEMENT_ID_PREFIX = 'mov_'
const MOVEMENT_COL_PREFIX = 'mov:'

const stripPrefix = (value) =>
  String(value || '').startsWith(MOVEMENT_COL_PREFIX)
    ? String(value).slice(MOVEMENT_COL_PREFIX.length)
    : String(value || '')

export function isMovementRow(row) {
  if (!row) return false
  return (
    row.recordType === 'movement' ||
    String(row.id || '').startsWith(MOVEMENT_ID_PREFIX) ||
    String(row.employee_id || '').startsWith(MOVEMENT_COL_PREFIX)
  )
}

function normalizeMovement(row) {
  if (!isMovementRow(row)) return null
  const outTime = String(row.outTime || '').trim()
  const returnTime = String(row.returnTime || '').trim()
  const status = row.status === 'returned' || Boolean(returnTime) ? 'returned' : 'out'
  return {
    id: row.id,
    recordType: 'movement',
    employeeId: stripPrefix(row.employeeId || row.employee_id || ''),
    employeeName: row.employeeName || '',
    employeeCode: row.employeeCode || '',
    department: row.department || '',
    date: stripPrefix(row.date || ''),
    outTime,
    returnTime,
    purpose: row.purpose || 'Work',
    destination: row.destination || '',
    reason: row.reason || '',
    status,
    createdByRole: row.createdByRole || 'employee',
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  }
}

export function subscribeAllMovements(onData, onError) {
  return subscribeTable(TABLES.attendance, {
    onData: (rows) => onData(rows.map(normalizeMovement).filter(Boolean)),
    onError,
  })
}

export function subscribeEmployeeMovements(employeeId, onData, onError) {
  return subscribeTable(TABLES.attendance, {
    filter: { column: 'employee_id', value: `${MOVEMENT_COL_PREFIX}${employeeId}` },
    onData: (rows) => onData(rows.map(normalizeMovement).filter(Boolean)),
    onError,
  })
}

export function subscribeMovementsOn(date, onData, onError) {
  return subscribeTable(TABLES.attendance, {
    filter: { column: 'date', value: `${MOVEMENT_COL_PREFIX}${date}` },
    onData: (rows) => onData(rows.map(normalizeMovement).filter(Boolean)),
    onError,
  })
}

export async function createMovement(data) {
  const id = `${MOVEMENT_ID_PREFIX}${crypto.randomUUID()}`
  const nowIso = new Date().toISOString()
  const cleanDate = stripPrefix(data.date || nowIso.slice(0, 10))
  const cleanEmpId = stripPrefix(data.employeeId || '')
  const returnTime = String(data.returnTime || '').trim()
  const payload = {
    recordType: 'movement',
    employeeId: cleanEmpId,
    employeeName: data.employeeName || '',
    employeeCode: data.employeeCode || '',
    department: data.department || '',
    date: cleanDate,
    outTime: String(data.outTime || '').trim(),
    returnTime,
    purpose: data.purpose || 'Work',
    destination: String(data.destination || '').trim(),
    reason: String(data.reason || '').trim(),
    status: returnTime ? 'returned' : 'out',
    createdByRole: data.createdByRole || 'employee',
    ...createdStamp(),
  }

  assertOk(
    await supabase.from(TABLES.attendance).insert({
      id,
      date: `${MOVEMENT_COL_PREFIX}${cleanDate}`,
      employee_id: `${MOVEMENT_COL_PREFIX}${cleanEmpId}`,
      data: payload,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.attendance)
  logActivity({
    action: 'Logged movement',
    module: 'Movement Register',
    target: payload.employeeName || 'Employee',
    details: [payload.purpose, payload.destination || payload.reason].filter(Boolean).join(' · '),
    tone: payload.status === 'out' ? 'warning' : 'success',
  })
  if (payload.createdByRole === 'employee') notifyAdminsMovementLogged(id)
  return { ...payload, id }
}

export async function updateMovement(id, patch) {
  const cleanPatch = { ...patch }
  if ('returnTime' in cleanPatch) {
    const rt = String(cleanPatch.returnTime || '').trim()
    cleanPatch.returnTime = rt
    cleanPatch.status = rt ? 'returned' : 'out'
  }
  const updated = await patchRow(TABLES.attendance, id, cleanPatch, {
    columns: (next) => ({
      ...(next.date ? { date: `${MOVEMENT_COL_PREFIX}${stripPrefix(next.date)}` } : {}),
      ...(next.employeeId
        ? { employee_id: `${MOVEMENT_COL_PREFIX}${stripPrefix(next.employeeId)}` }
        : {}),
    }),
  })
  logActivity({
    action: updated?.status === 'returned' ? 'Marked movement returned' : 'Updated movement',
    module: 'Movement Register',
    target: updated?.employeeName || id,
    details: [updated?.purpose, updated?.destination || updated?.reason].filter(Boolean).join(' · '),
  })
  return updated
}

export async function markMovementReturned(id, returnTime) {
  const now = new Date()
  const hhmm =
    String(returnTime || '').trim() ||
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return updateMovement(id, { returnTime: hhmm, status: 'returned' })
}

export async function deleteMovement(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.attendance)
    .select('data')
    .eq('id', id)
    .maybeSingle()
  assertOk(await supabase.from(TABLES.attendance).delete().eq('id', id))
  notifyTable(TABLES.attendance)
  logActivity({
    action: 'Deleted movement entry',
    module: 'Movement Register',
    target: existingRow?.data?.employeeName || id,
    details: existingRow?.data?.purpose || '',
    tone: 'danger',
  })
}
