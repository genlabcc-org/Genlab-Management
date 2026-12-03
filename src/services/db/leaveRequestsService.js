import { supabase } from '../supabase.js'
import { TABLES, assertOk } from './supabaseDb.js'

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
  return request
}
