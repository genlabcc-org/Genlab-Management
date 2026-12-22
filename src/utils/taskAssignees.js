/**
 * Shared helpers for resolving, matching, and serializing multiple assignees on tasks.
 * Fully backwards-compatible with older single-assignee tasks (`assigneeId` / `assigneeName`).
 */

export function resolveTaskAssignees(task, employees = []) {
  if (!task) {
    return { ids: [], names: [], members: [], isUnassigned: true }
  }

  const byId = new Map()
  const byName = new Map()
  employees.forEach((emp) => {
    if (emp?.id) byId.set(emp.id, emp)
    const key = String(emp?.name || '').trim().toLowerCase()
    if (key) byName.set(key, emp)
  })

  const ids = []
  const seenIds = new Set()
  const members = []
  const names = []
  const seenNames = new Set()

  const addMember = (emp, fallbackName = '') => {
    if (emp?.id) {
      if (!seenIds.has(emp.id)) {
        seenIds.add(emp.id)
        ids.push(emp.id)
        members.push(emp)
        const label = String(emp.name || fallbackName || '').trim()
        if (label) {
          names.push(label)
          seenNames.add(label.toLowerCase())
        }
      }
      return
    }
    const cleanName = String(fallbackName || '').trim()
    if (cleanName && !seenNames.has(cleanName.toLowerCase())) {
      seenNames.add(cleanName.toLowerCase())
      names.push(cleanName)
    }
  }

  const rawIds = []
  if (Array.isArray(task.assigneeIds)) {
    task.assigneeIds.forEach((id) => {
      const clean = String(id || '').trim()
      if (clean) rawIds.push(clean)
    })
  }
  const singleId = String(task.assigneeId || '').trim()
  if (singleId && !rawIds.includes(singleId)) rawIds.push(singleId)

  const rawNames = []
  if (Array.isArray(task.assigneeNames)) {
    task.assigneeNames.forEach((n) => {
      const clean = String(n || '').trim()
      if (clean) rawNames.push(clean)
    })
  }
  const singleName = String(task.assigneeName || '').trim()
  if (singleName && !rawNames.some((n) => n.toLowerCase() === singleName.toLowerCase())) {
    rawNames.push(singleName)
  }

  rawIds.forEach((id, idx) => {
    const emp = byId.get(id)
    if (emp) {
      addMember(emp)
    } else if (!seenIds.has(id)) {
      seenIds.add(id)
      ids.push(id)
      const fallback = rawNames[idx] || (rawIds.length === 1 ? singleName : '')
      if (fallback && !seenNames.has(fallback.toLowerCase())) {
        seenNames.add(fallback.toLowerCase())
        names.push(fallback)
      }
    }
  })

  if (ids.length === 0) {
    rawNames.forEach((n) => {
      const emp = byName.get(n.toLowerCase())
      addMember(emp, n)
    })
  }

  const isUnassigned = ids.length === 0 && names.length === 0
  return { ids, names, members, isUnassigned }
}

export function buildTaskAssigneePayload(assigneeIds = [], employeeById = {}) {
  const uniqueIds = [...new Set((assigneeIds || []).map((id) => String(id || '').trim()).filter(Boolean))]
  const names = uniqueIds.map((id) => employeeById[id]?.name || '').filter(Boolean)
  return {
    assigneeIds: uniqueIds,
    assigneeNames: names,
    assigneeId: uniqueIds[0] || '',
    assigneeName: names[0] || '',
  }
}

export function isTaskAssignedToEmployee(task, employee, employees = []) {
  if (!task || !employee) return false
  const { ids, names } = resolveTaskAssignees(task, employees)
  if (employee.id && ids.includes(employee.id)) return true
  const empNameKey = String(employee.name || '').trim().toLowerCase()
  if (empNameKey && names.some((n) => n.toLowerCase() === empNameKey)) return true
  return false
}

export function isTaskAssignedToAny(task, idSet, nameSet, employees = []) {
  const { ids, names } = resolveTaskAssignees(task, employees)
  if (ids.some((id) => idSet.has(id))) return true
  if (names.some((n) => nameSet.has(n.toLowerCase()))) return true
  return false
}

export function isTaskCreatedByEmployee(task, user, employee) {
  if (!task || task.createdByRole !== 'employee') return false
  const uid = String(user?.id || user?.uid || '').trim()
  const taskUid = String(task.ownerUid || task.createdBy || '').trim()
  if (uid && taskUid && uid === taskUid) return true
  if (employee?.id && task.createdByEmployeeId && employee.id === task.createdByEmployeeId) {
    return true
  }
  const creatorName = String(task.createdByName || '').trim().toLowerCase()
  if (!creatorName) return false
  const myNames = [employee?.name, user?.name]
    .map((n) => String(n || '').trim().toLowerCase())
    .filter(Boolean)
  return myNames.includes(creatorName)
}

export function buildTaskAssignmentNotificationPatch(
  existingTask,
  nextAssigneeIds = [],
  employees = [],
  assignedByName = '',
) {
  const prevIds = new Set(resolveTaskAssignees(existingTask, employees).ids)
  const newlyAddedIds = (nextAssigneeIds || []).filter((id) => id && !prevIds.has(id))
  if (newlyAddedIds.length === 0) return {}

  const now = Date.now()
  const prevSeenMap =
    existingTask?.seenByAssignees && typeof existingTask.seenByAssignees === 'object'
      ? { ...existingTask.seenByAssignees }
      : {}
  const prevAssignedMap =
    existingTask?.assignedAtByAssignee && typeof existingTask.assignedAtByAssignee === 'object'
      ? { ...existingTask.assignedAtByAssignee }
      : {}

  newlyAddedIds.forEach((id) => {
    delete prevSeenMap[id]
    prevAssignedMap[id] = now
  })

  return {
    assignedByRole: 'admin',
    ...(assignedByName ? { assignedByName } : {}),
    assignedAt: now,
    assignedAtByAssignee: prevAssignedMap,
    seenByAssigneeAt: null,
    seenByAssignees: prevSeenMap,
  }
}
