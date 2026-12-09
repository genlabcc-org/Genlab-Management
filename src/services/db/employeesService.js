import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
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
  const { data: rows } = await supabase.from(TABLES.employees).select('code')
  const maxNum = (rows || []).reduce((max, row) => {
    const match = String(row.code || '').match(/^GL-(\d+)$/i)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return formatCode(maxNum + 1)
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
  logActivity({
    action: 'Onboarded employee',
    module: 'Employees',
    target: `${data.name || 'Employee'} (${code})`,
    details: [data.role, data.department].filter(Boolean).join(' · '),
    tone: 'success',
  })
  return { ...payload, id }
}

const employeeColumns = (data) => ({
  code: String(data.code || '').trim() || null,
  email: String(data.email || '').trim().toLowerCase() || null,
  device_person_id: String(data.devicePersonId || '').trim() || null,
})

/** Merges `patch` into the employee without losing changes saved at the same moment. */
export async function updateEmployee(id, patch) {
  const updated = await patchRow(TABLES.employees, id, patch, { columns: employeeColumns })
  const target = updated?.name ? `${updated.name}${updated.code ? ` (${updated.code})` : ''}` : id
  if (patch.status === 'Inactive' && patch.offboardedAt) {
    logActivity({
      action: 'Offboarded employee',
      module: 'Employees',
      target,
      details: [patch.exitType, patch.lastWorkingDay ? `LWD ${patch.lastWorkingDay}` : '']
        .filter(Boolean)
        .join(' · '),
      tone: 'warning',
    })
  } else if (patch.status === 'Active' && patch.offboardedAt === '') {
    logActivity({
      action: 'Reactivated employee',
      module: 'Employees',
      target,
      tone: 'success',
    })
  } else if (patch.accessRole) {
    logActivity({
      action: 'Changed user role',
      module: 'Users & Roles',
      target,
      details: `Role set to ${patch.accessRole === 'admin' ? 'Admin' : 'Employee'}`,
    })
  } else if (Array.isArray(patch.permissions)) {
    logActivity({
      action: 'Updated module access',
      module: 'Users & Roles',
      target,
      details: `${patch.permissions.length} page${patch.permissions.length === 1 ? '' : 's'} enabled`,
    })
  } else if (patch.name || patch.role || patch.department || patch.salary !== undefined) {
    logActivity({
      action: 'Updated employee',
      module: 'Employees',
      target,
      details: [updated?.role, updated?.department].filter(Boolean).join(' · '),
    })
  }
}

export async function deleteEmployee(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.employees)
    .select('code, data')
    .eq('id', id)
    .maybeSingle()
  const empName = existingRow?.data?.name || 'Employee'
  const empCode = existingRow?.code || existingRow?.data?.code || ''

  // Cascade-delete all attendance records, movement logs, and leave requests belonging to this employee.
  await Promise.all([
    supabase.from(TABLES.attendance).delete().eq('employee_id', id),
    supabase.from(TABLES.attendance).delete().eq('employee_id', `mov:${id}`),
    supabase.from(TABLES.leaveRequests).delete().eq('employee_id', id),
  ])
  assertOk(await supabase.from(TABLES.employees).delete().eq('id', id))
  notifyTable(TABLES.attendance)
  notifyTable(TABLES.leaveRequests)
  notifyTable(TABLES.employees)
  logActivity({
    action: 'Deleted employee',
    module: 'Employees',
    target: empCode ? `${empName} (${empCode})` : empName,
    details: 'Removed employee, attendance, and leave records',
    tone: 'danger',
  })
}
