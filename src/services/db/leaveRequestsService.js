import { supabase } from '../supabase.js'
import { TABLES, assertOk, notifyTable, subscribeTable } from './supabaseDb.js'

function normalizeLeaveRow(row) {
  if (!row) return null
  return {
    id: row.id,
    employeeId: row.employee_id || row.employeeId || '',
    leaveType: row.leave_type || row.leaveType || 'Leave',
    leavePeriod: row.leave_period || row.leavePeriod || 'single',
    leaveDate: row.leave_date || row.leaveDate || '',
    endDate: row.end_date || row.endDate || '',
    reason: row.reason || '',
    status: String(row.status || 'pending').toLowerCase(),
    createdAt: row.createdAt || (row.created_at ? Date.parse(row.created_at) : 0),
  }
}

export function subscribeLeaveRequests(onData, onError) {
  return subscribeTable(TABLES.leaveRequests, {
    onData: (rows) => onData(rows.map(normalizeLeaveRow).filter(Boolean)),
    onError,
  })
}

export async function createLeaveRequest(values, employeeId) {
  const request = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    employee_id: employeeId || null,
    leave_type: values.leaveType,
    leave_period:
      values.leavePeriod === 'partial'
        ? `partial (${values.partialSession})`
        : values.leavePeriod,
    leave_date: values.date,
    end_date: values.leavePeriod === 'multiple' ? values.endDate : null,
    reason: values.reason.trim(),
    status: 'pending',
  }

  assertOk(await supabase.from(TABLES.leaveRequests).insert(request))
  notifyTable(TABLES.leaveRequests)
  return request
}

export async function updateLeaveRequestStatus(id, status) {
  assertOk(
    await supabase
      .from(TABLES.leaveRequests)
      .update({ status: String(status || 'pending').toLowerCase() })
      .eq('id', id),
  )
  notifyTable(TABLES.leaveRequests)
}
