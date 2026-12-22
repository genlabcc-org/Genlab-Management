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

export function resolveEntityOrg(entity, organizationsById = {}) {
  if (!entity) return { id: '', name: '', key: '', hasOrg: false }
  const id = String(entity.organizationId || '').trim()
  const rawName = String(
    entity.organization || entity.company || (id ? organizationsById[id]?.name : '') || '',
  ).trim()
  const name = rawName || (id ? String(organizationsById[id]?.name || '').trim() : '')
  const key = name.toLowerCase()
  return { id, name, key, hasOrg: Boolean(id || key) }
}

export function buildClientOrgLookup(clients = []) {
  const byName = {}
  ;(clients || []).forEach((client) => {
    const candidates = [
      client.companyName,
      client.displayName,
      client.name,
      [client.firstName, client.lastName].filter(Boolean).join(' '),
    ]
    candidates.forEach((label) => {
      const key = String(label || '').trim().toLowerCase()
      if (key && !byName[key]) byName[key] = client
    })
  })
  return byName
}

export function resolveProjectOrgInfo(
  project,
  { clientsByName = {}, employeesById = {}, organizationsById = {} } = {},
) {
  const ids = new Set()
  const names = new Set()
  let primaryId = ''
  let primaryName = ''

  const addOrg = (org) => {
    if (!org?.hasOrg) return
    if (org.id) {
      ids.add(org.id)
      if (!primaryId) primaryId = org.id
    }
    if (org.key) {
      names.add(org.key)
      if (!primaryName) primaryName = org.name
    }
  }

  if (project) {
    addOrg(resolveEntityOrg(project, organizationsById))

    const clientKey = String(project.client || '').trim().toLowerCase()
    if (clientKey && clientsByName[clientKey]) {
      addOrg(resolveEntityOrg(clientsByName[clientKey], organizationsById))
    }

    const memberIds = new Set()
    if (project.leadId) memberIds.add(project.leadId)
    if (Array.isArray(project.memberIds)) {
      project.memberIds.forEach((id) => {
        if (id) memberIds.add(id)
      })
    }
    memberIds.forEach((empId) => {
      if (employeesById[empId]) {
        addOrg(resolveEntityOrg(employeesById[empId], organizationsById))
      }
    })
  }

  return {
    ids,
    names,
    primaryId,
    primaryName,
    hasOrg: ids.size > 0 || names.size > 0,
  }
}

export function resolveTaskOrgInfo(
  task,
  {
    projectsById = {},
    projectsByName = {},
    clientsByName = {},
    employeesById = {},
    employees = [],
    organizationsById = {},
  } = {},
) {
  const ids = new Set()
  const names = new Set()
  let primaryId = ''
  let primaryName = ''

  const addOrg = (org) => {
    if (!org?.hasOrg) return
    if (org.id) {
      ids.add(org.id)
      if (!primaryId) primaryId = org.id
    }
    if (org.key) {
      names.add(org.key)
      if (!primaryName) primaryName = org.name
    }
  }

  if (!task) {
    return { ids, names, primaryId, primaryName, hasOrg: false }
  }

  // 1. Direct organization saved on the task
  addOrg(resolveEntityOrg(task, organizationsById))

  // 2. Organization derived from the linked project (client / lead / members)
  if (ids.size === 0 && names.size === 0) {
    const projNameKey = String(task.projectName || '').trim().toLowerCase()
    const project =
      (task.projectId && projectsById[task.projectId]) ||
      (projNameKey && projectsByName[projNameKey]) ||
      null
    if (project) {
      const projOrg = resolveProjectOrgInfo(project, {
        clientsByName,
        employeesById,
        organizationsById,
      })
      projOrg.ids.forEach((id) => ids.add(id))
      projOrg.names.forEach((n) => names.add(n))
      primaryId = projOrg.primaryId
      primaryName = projOrg.primaryName
    }
  }

  // 3. Fallback to task creator's organization (if employee-created)
  if (ids.size === 0 && names.size === 0) {
    let creator = task.createdByEmployeeId ? employeesById[task.createdByEmployeeId] : null
    if (!creator && task.createdByName) {
      const key = String(task.createdByName).trim().toLowerCase()
      creator = employees.find((e) => String(e.name || '').trim().toLowerCase() === key) || null
    }
    if (creator) {
      addOrg(resolveEntityOrg(creator, organizationsById))
    }
  }

  return {
    ids,
    names,
    primaryId,
    primaryName,
    hasOrg: ids.size > 0 || names.size > 0,
  }
}

export function isUnassignedTaskVisibleToEmployee(task, employee, context = {}) {
  const empOrg = resolveEntityOrg(employee, context.organizationsById)
  const taskOrg = resolveTaskOrgInfo(task, context)

  if (!taskOrg.hasOrg) {
    return !empOrg.hasOrg
  }
  if (!empOrg.hasOrg) return false
  if (empOrg.id && taskOrg.ids.has(empOrg.id)) return true
  if (empOrg.key && taskOrg.names.has(empOrg.key)) return true
  return false
}

export function taskOrgMatchesFilter(task, orgVal, context = {}) {
  if (!orgVal || orgVal === 'all') return true
  const taskOrg = resolveTaskOrgInfo(task, context)
  if (!taskOrg.hasOrg) return false
  if (orgVal.startsWith('name:')) {
    return taskOrg.names.has(orgVal.slice(5))
  }
  if (taskOrg.ids.has(orgVal)) return true
  const orgNameKey = String(context.organizationsById?.[orgVal]?.name || '')
    .trim()
    .toLowerCase()
  return Boolean(orgNameKey && taskOrg.names.has(orgNameKey))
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
