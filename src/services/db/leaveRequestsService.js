import { supabase } from '../supabase.js'
import { auth } from '../firebase.js'
import { notifyAdminsLeaveSubmitted, notifyEmployeeLeaveDecided } from '../pushNotifications.js'
import { TABLES, assertOk, notifyTable, subscribeTable } from './supabaseDb.js'

export function normalizeLeaveRequest(row) {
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
    onData: (rows) => onData(rows.map(normalizeLeaveRequest).filter(Boolean)),
    onError,
  })
}

export async function getMyLeaveRequests() {
  const firebaseUser = auth.currentUser
  if (!firebaseUser) {
    const error = new Error('Your session has expired. Please sign in again.')
    error.code = 'unauthenticated'
    throw error
  }

  const token = await firebaseUser.getIdToken()
  const response = await fetch('/api/leave-requests', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(result.error || 'Could not load your leave requests.')
    error.code = response.status === 401 ? 'unauthenticated' : 'leave-request-read-failed'
    throw error
  }
  if (!Array.isArray(result.requests)) {
    throw new Error('The leave request service returned an invalid response.')
  }
  return result.requests.map(normalizeLeaveRequest).filter(Boolean)
}

export async function createLeaveRequest(values, employeeId, employeeName = '') {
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
  notifyAdminsLeaveSubmitted({
    requestId: request.id,
    employeeName,
    leaveType: request.leave_type,
    leavePeriod: request.leave_period,
    leaveDate: request.leave_date,
    endDate: request.end_date || '',
    reason: request.reason,
  })
  return request
}

export async function updateLeaveRequestStatus(id, status) {
  const nextStatus = String(status || 'pending').toLowerCase()
  assertOk(await supabase.from(TABLES.leaveRequests).update({ status: nextStatus }).eq('id', id))
  notifyTable(TABLES.leaveRequests)
  if (nextStatus === 'approved' || nextStatus === 'rejected') notifyEmployeeLeaveDecided(id)
}

export async function withdrawMyLeaveRequest(id) {
  const firebaseUser = auth.currentUser
  if (!firebaseUser) {
    const error = new Error('Your session has expired. Please sign in again.')
    error.code = 'unauthenticated'
    throw error
  }

  const token = await firebaseUser.getIdToken()
  const response = await fetch('/api/leave-requests', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id }),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.error || 'Could not withdraw leave request.')
    error.code = response.status === 401 ? 'unauthenticated' : 'leave-request-withdraw-failed'
    throw error
  }
  notifyTable(TABLES.leaveRequests)
  notifyTable(TABLES.attendance)
  return normalizeLeaveRequest(result.request)
}
