import { supabase } from '../supabase.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  fromRow,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

const formatCode = (n) => `GL-${String(n).padStart(3, '0')}`

export function subscribeEmployees(onData, onError) {
  return subscribeTable(TABLES.employees, { onData, onError })
}

export async function listEmployeesOnce() {
  const rows = assertOk(await supabase.from(TABLES.employees).select('*')) || []
  return rows.map(fromRow)
}

async function allocateNextEmployeeCode() {
  // Prefer atomic Postgres RPC function from supabase/schema.sql
  const { data: rpcNext, error: rpcError } = await supabase.rpc('next_employee_counter')
  if (!rpcError && Number.isFinite(Number(rpcNext))) {
    return formatCode(Number(rpcNext))
  }

  // Fallback if RPC isn't installed: read/increment counters row
  const { data: row } = await supabase
    .from(TABLES.counters)
    .select('next')
    .eq('id', 'employees')
    .maybeSingle()

  const next = Number(row?.next || 1)
  await supabase.from(TABLES.counters).upsert({ id: 'employees', next: next + 1 })
  return formatCode(next)
}

/** The employee linked to this device Person ID, read fresh from the database. */
export async function findEmployeeByPersonId(personId) {
  const id = String(personId || '').trim()
  if (!id) return null
  const rows = assertOk(
    await supabase.from(TABLES.employees).select('*').ilike('device_person_id', id.replace(/[\\%_]/g, (ch) => `\\${ch}`)).limit(1),
  )
  return rows?.[0] ? fromRow(rows[0]) : null
}

/**
 * Creates an employee unless one with the same device Person ID already exists
 * (returns null then). With the unique index from supabase/schema.sql this also holds
 * when two tabs or devices create at the same moment.
 */
export async function createEmployeeOnce(data) {
  try {
    return await createEmployee(data)
  } catch (err) {
    if (err.code === '23505') return null // unique Person ID: someone else created it first
    throw err
  }
}

/**
 * Creates an employee with the next sequential code (GL-001, GL-002 …).
 */
export async function createEmployee(data) {
  const id = crypto.randomUUID()
  const customCode = String(data.code || '').trim()
  const code = customCode || (await allocateNextEmployeeCode())
  const nowIso = new Date().toISOString()
  const payload = { ...data, code, ...createdStamp() }

  assertOk(
    await supabase.from(TABLES.employees).insert({
      id,
      code,
      email: String(data.email || '').trim().toLowerCase() || null,
      device_person_id: String(data.devicePersonId || '').trim() || null,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.employees)
  return { ...payload, id }
}

const employeeColumns = (data) => ({
  code: String(data.code || '').trim() || null,
  email: String(data.email || '').trim().toLowerCase() || null,
  device_person_id: String(data.devicePersonId || '').trim() || null,
})

/** Merges `patch` into the employee without losing changes saved at the same moment. */
export async function updateEmployee(id, patch) {
  await patchRow(TABLES.employees, id, patch, { columns: employeeColumns })
}

export async function deleteEmployee(id) {
  assertOk(await supabase.from(TABLES.employees).delete().eq('id', id))
  notifyTable(TABLES.employees)
}
