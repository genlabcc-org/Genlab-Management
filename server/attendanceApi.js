import { selfPunch } from '../src/utils/selfAttendance.js'
import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { check } from './financeRules.js'

const SAVE_ATTEMPTS = 5
const clean = (value) => String(value || '').trim().toLowerCase()

/** Today and the time in India, so a wrong phone clock cannot change attendance. */
export function indiaNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return { today: `${parts.year}-${parts.month}-${parts.day}`, now: `${parts.hour}:${parts.minute}` }
}

/** The employee linked to this login: the same rule as private.employee_id() in the database. */
async function linkedEmployee(db, user) {
  const { data: account, error } = await db
    .from('users')
    .select('data')
    .eq('id', user.localId)
    .maybeSingle()
  check(!error, 'Could not check your account. Try again.', 502)
  const employeeId = account?.data?.employeeId
  check(employeeId, 'No employee profile is linked to your account. Contact HR.', 403)

  const { data: employee, error: employeeError } = await db
    .from('employees')
    .select('id,email,data')
    .eq('id', employeeId)
    .maybeSingle()
  check(!employeeError, 'Could not load your employee profile. Try again.', 502)
  const email = clean(user.email)
  check(
    employee && clean(account.data.email) === email && clean(employee.email) === email,
    'No employee profile is linked to your account. Contact HR.',
    403,
  )
  return employee
}

/** An employee checks themselves in or out for today: { action, reason }. */
export async function attendanceRequest(db, user, body, clock = indiaNow()) {
  const action = body?.action
  check(action === 'check-in' || action === 'check-out', 'Unknown attendance action.')
  const { today, now } = clock
  const employee = await linkedEmployee(db, user)
  check(employee.data?.status !== 'Inactive', 'Your employee profile is not active.', 403)
  check(
    !employee.data?.joinDate || employee.data.joinDate <= today,
    'Your attendance starts on your joining date.',
  )

  const id = `${today}_${employee.id}`
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const { data: row, error } = await db
      .from('attendance')
      .select('data,updated_at')
      .eq('id', id)
      .maybeSingle()
    check(!error, 'Could not read your attendance. Try again.', 502)

    const { error: problem, patch } = selfPunch({
      record: row?.data || null,
      action,
      reason: body.reason,
      now,
    })
    check(!problem, problem)

    const data = {
      ...(row?.data || {}),
      ...patch,
      date: today,
      employeeId: employee.id,
      updatedAt: Date.now(),
      updatedBy: user.localId,
    }
    const updated_at = new Date().toISOString()
    if (row) {
      const { data: saved, error: saveError } = await db
        .from('attendance')
        .update({ data, updated_at })
        .eq('id', id)
        .eq('updated_at', row.updated_at)
        .select('id')
      check(!saveError, 'Could not save your attendance. Try again.', 502)
      if (saved?.length) return { ok: true, date: today, time: now }
    } else {
      const { error: saveError } = await db
        .from('attendance')
        .insert({ id, date: today, employee_id: employee.id, data, updated_at })
      if (!saveError) return { ok: true, date: today, time: now }
      // 23505: a scan created the day a moment ago, so check the rules again with it.
      check(saveError.code === '23505', 'Could not save your attendance. Try again.', 502)
    }
  }
  check(false, 'Your attendance changed while saving. Try again.', 409)
}

export function handleAttendance(req, res, env = process.env) {
  return handleAuthenticatedRequest(req, res, env, (db, user, body) =>
    attendanceRequest(db, user, body),
  )
}
