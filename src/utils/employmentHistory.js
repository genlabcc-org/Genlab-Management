import { toISODate } from './date.js'

const NEXT_STAGE_MAP = {
  Intern: 'Trainee',
  Trainee: 'Full-time',
  'Part-time': 'Full-time',
  Contract: 'Full-time',
}

/** Suggests the natural next employment type when promoting/converting an employee. */
export function suggestedNextEmploymentType(currentType) {
  return NEXT_STAGE_MAP[String(currentType || '').trim()] || ''
}

/**
 * Returns the employee's chronological employment stages (oldest -> newest).
 * Falls back to a single derived stage for employees created before history tracking.
 */
export function getEmploymentHistory(employee) {
  if (!employee) return []
  const stored = Array.isArray(employee.employmentHistory) ? employee.employmentHistory : []
  if (stored.length > 0) {
    return stored.map((entry, idx) => ({
      id: entry.id || `stage-${idx}`,
      type: entry.type || employee.type || 'Full-time',
      role: entry.role ?? employee.role ?? '',
      salary: entry.salary ?? '',
      startDate: entry.startDate || employee.joinDate || '',
      endDate: entry.endDate || '',
      note: entry.note || '',
      changedAt: entry.changedAt || '',
    }))
  }

  return [
    {
      id: 'initial',
      type: employee.type || 'Full-time',
      role: employee.role || '',
      salary: employee.salary ?? '',
      startDate: employee.joinDate || '',
      endDate: employee.status === 'Inactive' ? employee.lastWorkingDay || '' : '',
      note: 'Joined',
      changedAt: '',
    },
  ]
}

/** Builds the initial single-item history array when onboarding a new employee. */
export function createInitialEmploymentHistory({ type, role, salary, startDate }) {
  return [
    {
      id: crypto.randomUUID(),
      type: type || 'Full-time',
      role: String(role || '').trim(),
      ...(salary !== '' && salary != null ? { salary: Number(salary) } : {}),
      startDate: startDate || toISODate(),
      endDate: '',
      note: 'Joined',
      changedAt: new Date().toISOString(),
    },
  ]
}

/**
 * Builds an update patch that transitions an employee to a new employment type
 * while closing out the current stage and appending the new stage to history.
 */
export function buildEmploymentTransition(
  employee,
  { nextType, effectiveDate, role, salary, note = '' },
) {
  const date = effectiveDate || toISODate()
  const nextRole = role != null ? String(role).trim() : employee.role || ''
  const hasSalary = salary !== '' && salary != null && !Number.isNaN(Number(salary))
  const nextSalary = hasSalary ? Number(salary) : ''

  const existing = getEmploymentHistory(employee)
  const closedHistory = existing.map((stage, idx) => {
    if (idx === existing.length - 1 && !stage.endDate) {
      return { ...stage, endDate: date }
    }
    return stage
  })

  const newStage = {
    id: crypto.randomUUID(),
    type: nextType,
    role: nextRole,
    ...(hasSalary ? { salary: nextSalary } : {}),
    startDate: date,
    endDate: '',
    note: String(note || '').trim(),
    changedAt: new Date().toISOString(),
  }

  return {
    type: nextType,
    ...(nextRole ? { role: nextRole } : {}),
    ...(salary !== undefined ? { salary: nextSalary } : {}),
    employmentHistory: [...closedHistory, newStage],
  }
}

/**
 * Removes the latest transition and restores the previous stage as active.
 * Returns null if there is only one stage.
 */
export function revertLastEmploymentTransition(employee) {
  const existing = Array.isArray(employee?.employmentHistory) ? employee.employmentHistory : []
  if (existing.length <= 1) return null

  const trimmed = existing.slice(0, -1).map((stage, idx, arr) =>
    idx === arr.length - 1 ? { ...stage, endDate: '' } : stage,
  )
  const activeStage = trimmed[trimmed.length - 1]

  return {
    type: activeStage.type || employee.type || 'Full-time',
    ...(activeStage.role ? { role: activeStage.role } : {}),
    ...(activeStage.salary !== undefined ? { salary: activeStage.salary } : {}),
    employmentHistory: trimmed,
  }
}
