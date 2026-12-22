import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
import { isAnnouncementRow } from './announcementsService.js'
import { isRoleRow } from './rolesService.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

/** Tasks are personal: each user only sees the tasks they own. */
export function subscribeMyTasks(uid, onData, onError) {
  return subscribeTable(TABLES.tasks, {
    filter: { column: 'owner_uid', value: uid },
    onData: (rows) => onData(rows.filter((row) => !isAnnouncementRow(row) && !isRoleRow(row))),
    onError,
  })
}

/** All workspace tasks and planner events (used by Tasks & Planner Calendar pages). */
export function subscribeAllTasks(onData, onError) {
  return subscribeTable(TABLES.tasks, {
    onData: (rows) => onData(rows.filter((row) => !isAnnouncementRow(row) && !isRoleRow(row))),
    onError,
  })
}

const isTaskDropped = (task) => {
  const raw = String(task?.status || '').trim().toLowerCase()
  return raw === 'dropped' || raw === 'drop' || raw === 'cancelled' || raw === 'canceled'
}

const isTaskCompleted = (task) => {
  if (isTaskDropped(task)) return false
  const raw = String(task?.status || '').trim().toLowerCase()
  return Boolean(task?.done) || raw === 'done' || raw === 'completed' || raw === 'complete'
}

/**
 * Keeps a project's status & progress synced with its tasks:
 *  - When all active (non-dropped) tasks are completed, automatically marks the project Completed (100%).
 *  - When a Completed project receives a new open task or has a task reopened, moves it back to Active.
 *  - Leaves Dropped projects untouched.
 */
async function syncProjectCompletion(projectId) {
  const cleanProjectId = String(projectId || '').trim()
  if (!cleanProjectId) return

  try {
    const projectRow = assertOk(
      await supabase
        .from(TABLES.projects)
        .select('data')
        .eq('id', cleanProjectId)
        .maybeSingle(),
    )
    if (!projectRow?.data) return

    const project = projectRow.data
    const currentStatus = project.status || 'Active'
    if (currentStatus === 'Dropped') return

    const projNameKey = String(project.name || '').trim().toLowerCase()
    const taskRows = assertOk(await supabase.from(TABLES.tasks).select('data')) || []
    const activeTasks = taskRows
      .map((row) => row?.data)
      .filter((d) => {
        if (!d || d.kind === 'event' || isTaskDropped(d)) return false
        if (d.projectId === cleanProjectId) return true
        return Boolean(
          !d.projectId &&
            projNameKey &&
            String(d.projectName || '').trim().toLowerCase() === projNameKey,
        )
      })

    if (activeTasks.length === 0) return

    const doneCount = activeTasks.filter(isTaskCompleted).length
    const progress = Math.round((doneCount / activeTasks.length) * 100)
    const allDone = doneCount === activeTasks.length

    if (allDone && currentStatus !== 'Completed') {
      await patchRow(TABLES.projects, cleanProjectId, {
        status: 'Completed',
        progress: 100,
      })
      logActivity({
        action: 'Auto-completed project',
        module: 'Projects',
        target: project.name || cleanProjectId,
        details: `All ${activeTasks.length} ${activeTasks.length === 1 ? 'task' : 'tasks'} completed`,
        tone: 'success',
      })
    } else if (!allDone && currentStatus === 'Completed') {
      await patchRow(TABLES.projects, cleanProjectId, {
        status: 'Active',
        progress,
      })
      logActivity({
        action: 'Reopened project',
        module: 'Projects',
        target: project.name || cleanProjectId,
        details: `${doneCount}/${activeTasks.length} tasks completed`,
        tone: 'info',
      })
    } else if (Number(project.progress || 0) !== progress) {
      await patchRow(TABLES.projects, cleanProjectId, { progress })
    }
  } catch {
    // Non-blocking: task save already succeeded.
  }
}

export async function createTask(data) {
  const id = crypto.randomUUID()
  const ownerUid = auth.currentUser?.uid || ''
  const now = Date.now()
  const nowIso = new Date(now).toISOString()
  const status = data.status || (data.done ? 'done' : 'todo')
  const isDone = status === 'done' || Boolean(data.done)
  const task = {
    done: isDone,
    status,
    ...data,
    ...(isDone ? { completedAt: data.completedAt || now } : { completedAt: null }),
    ownerUid,
    ...createdStamp(),
  }

  assertOk(
    await supabase.from(TABLES.tasks).insert({
      id,
      owner_uid: ownerUid,
      data: task,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.tasks)
  logActivity({
    action: task.kind === 'event' ? 'Scheduled event' : 'Created task',
    module: task.kind === 'event' ? 'Planner' : 'Tasks',
    target: task.title || 'Untitled',
    details: [task.dueDate || task.date, task.projectName].filter(Boolean).join(' · '),
    tone: 'success',
  })
  if (task.projectId && task.kind !== 'event') {
    await syncProjectCompletion(task.projectId)
  }
  return { ...task, id }
}

export async function updateTask(id, patch) {
  const statusTouched = patch.status !== undefined || patch.done !== undefined
  const affectsCompletion =
    statusTouched ||
    patch.projectId !== undefined ||
    patch.kind !== undefined

  let existingData = null
  if (affectsCompletion && (statusTouched || patch.projectId !== undefined)) {
    const { data: existingRow } = await supabase
      .from(TABLES.tasks)
      .select('data')
      .eq('id', id)
      .maybeSingle()
    existingData = existingRow?.data || null
  }

  const prevProjectId = String(existingData?.projectId || '').trim()
  let nextPatch = patch
  if (statusTouched && patch.completedAt === undefined) {
    const nextDone =
      patch.status !== undefined ? patch.status === 'done' : Boolean(patch.done)
    nextPatch = {
      ...patch,
      completedAt: nextDone ? existingData?.completedAt || Date.now() : null,
    }
  }

  const updated = await patchRow(TABLES.tasks, id, nextPatch)

  if (affectsCompletion) {
    const nextProjectId = String(updated?.projectId || '').trim()
    const projectIds = [...new Set([prevProjectId, nextProjectId].filter(Boolean))]
    for (const pid of projectIds) {
      await syncProjectCompletion(pid)
    }
  }
}

/**
 * Atomically claims an unassigned task for `employee` and moves it to `in-progress`.
 * Uses optimistic concurrency on `updated_at` so two employees clicking Start at the
 * same time cannot overwrite each other.
 */
export async function claimTask(id, employee) {
  const empId = String(employee?.id || '').trim()
  const empName = String(employee?.name || '').trim()
  if (!empId) throw new Error('Employee profile is required to start a task.')

  const existingRow = assertOk(
    await supabase.from(TABLES.tasks).select('data, updated_at').eq('id', id).maybeSingle(),
  )
  if (!existingRow) throw new Error('Task not found.')

  const current = existingRow.data || {}
  const existingIds = Array.isArray(current.assigneeIds)
    ? current.assigneeIds.filter((v) => String(v || '').trim())
    : []
  const alreadyAssigned =
    existingIds.length > 0 ||
    Boolean(String(current.assigneeId || '').trim()) ||
    Boolean(String(current.assigneeName || '').trim())

  if (alreadyAssigned) {
    notifyTable(TABLES.tasks)
    const claimedLabel =
      (Array.isArray(current.assigneeNames) && current.assigneeNames.filter(Boolean).join(', ')) ||
      current.assigneeName ||
      'another team member'
    return {
      claimed: false,
      claimedBy: claimedLabel,
    }
  }

  const nowIso = new Date().toISOString()
  const nextData = {
    ...current,
    assigneeIds: [empId],
    assigneeNames: empName ? [empName] : [],
    assigneeId: empId,
    assigneeName: empName,
    assignedByRole: 'employee',
    status: current.status || 'todo',
    done: Boolean(current.done || current.status === 'done'),
    startedAt: nowIso,
    updatedAt: Date.now(),
  }

  const updatedRows = assertOk(
    await supabase
      .from(TABLES.tasks)
      .update({ data: nextData, updated_at: nowIso })
      .eq('id', id)
      .eq('updated_at', existingRow.updated_at)
      .select('id'),
  )

  if (!updatedRows || updatedRows.length === 0) {
    const latest = assertOk(
      await supabase.from(TABLES.tasks).select('data').eq('id', id).maybeSingle(),
    )
    notifyTable(TABLES.tasks)
    return {
      claimed: false,
      claimedBy: latest?.data?.assigneeName || 'another team member',
    }
  }

  notifyTable(TABLES.tasks)
  logActivity({
    action: 'Assigned task to self',
    module: 'Tasks',
    target: nextData.title || id,
    details: [empName, nextData.projectName].filter(Boolean).join(' · '),
    tone: 'info',
  })

  return { claimed: true, task: { ...nextData, id } }
}

/**
 * Releases `employee` from a task. If other assignees remain, keeps the task assigned
 * to them; otherwise moves it back to the unassigned pool.
 */
export async function unassignTask(id, employeeOrName = '') {
  const empId = typeof employeeOrName === 'object' ? String(employeeOrName?.id || '').trim() : ''
  const empName =
    typeof employeeOrName === 'object'
      ? String(employeeOrName?.name || '').trim()
      : String(employeeOrName || '').trim()

  const existingRow = assertOk(
    await supabase.from(TABLES.tasks).select('data').eq('id', id).maybeSingle(),
  )
  const current = existingRow?.data || {}

  const curIds = []
  if (Array.isArray(current.assigneeIds)) {
    current.assigneeIds.forEach((v) => {
      const clean = String(v || '').trim()
      if (clean && !curIds.includes(clean)) curIds.push(clean)
    })
  }
  if (current.assigneeId && !curIds.includes(String(current.assigneeId).trim())) {
    curIds.push(String(current.assigneeId).trim())
  }

  const curNames = Array.isArray(current.assigneeNames)
    ? current.assigneeNames.map((n) => String(n || '').trim())
    : current.assigneeName
      ? [String(current.assigneeName).trim()]
      : []

  const remainingIds = []
  const remainingNames = []
  if (empId && curIds.length > 1) {
    curIds.forEach((cid, idx) => {
      if (cid !== empId) {
        remainingIds.push(cid)
        if (curNames[idx]) remainingNames.push(curNames[idx])
      }
    })
  }

  const isNowUnassigned = remainingIds.length === 0
  const updated = await patchRow(TABLES.tasks, id, {
    assigneeIds: remainingIds,
    assigneeNames: remainingNames,
    assigneeId: remainingIds[0] || '',
    assigneeName: remainingNames[0] || '',
    ...(isNowUnassigned ? { startedAt: '', status: 'todo', done: false } : {}),
  })
  logActivity({
    action: 'Unassigned task',
    module: 'Tasks',
    target: updated?.title || id,
    details: [empName, updated?.projectName].filter(Boolean).join(' · '),
    tone: 'neutral',
  })
  if (isNowUnassigned && updated?.projectId && updated?.kind !== 'event') {
    await syncProjectCompletion(updated.projectId)
  }
  return { updated, isNowUnassigned }
}

export async function deleteTask(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.tasks)
    .select('data')
    .eq('id', id)
    .maybeSingle()
  assertOk(await supabase.from(TABLES.tasks).delete().eq('id', id))
  notifyTable(TABLES.tasks)
  const item = existingRow?.data
  logActivity({
    action: item?.kind === 'event' ? 'Deleted event' : 'Deleted task',
    module: item?.kind === 'event' ? 'Planner' : 'Tasks',
    target: item?.title || id,
    tone: 'danger',
  })
  if (item?.projectId && item?.kind !== 'event') {
    await syncProjectCompletion(item.projectId)
  }
}
