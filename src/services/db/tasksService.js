import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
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
    onData,
    onError,
  })
}

/** All workspace tasks and planner events (used by Tasks & Planner Calendar pages). */
export function subscribeAllTasks(onData, onError) {
  return subscribeTable(TABLES.tasks, { onData, onError })
}

export async function createTask(data) {
  const id = crypto.randomUUID()
  const ownerUid = auth.currentUser?.uid || ''
  const nowIso = new Date().toISOString()
  const task = {
    done: false,
    status: data.status || (data.done ? 'done' : 'todo'),
    ...data,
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
  return { ...task, id }
}

export async function updateTask(id, patch) {
  await patchRow(TABLES.tasks, id, patch)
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
  const alreadyAssigned =
    Boolean(String(current.assigneeId || '').trim()) ||
    Boolean(String(current.assigneeName || '').trim())

  if (alreadyAssigned) {
    notifyTable(TABLES.tasks)
    return {
      claimed: false,
      claimedBy: current.assigneeName || 'another team member',
    }
  }

  const nowIso = new Date().toISOString()
  const nextData = {
    ...current,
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

/** Releases a task back to the unassigned pool so another team member can start it. */
export async function unassignTask(id, employeeName = '') {
  const updated = await patchRow(TABLES.tasks, id, {
    assigneeId: '',
    assigneeName: '',
    startedAt: '',
    status: 'todo',
    done: false,
  })
  logActivity({
    action: 'Unassigned task',
    module: 'Tasks',
    target: updated?.title || id,
    details: [employeeName, updated?.projectName].filter(Boolean).join(' · '),
    tone: 'neutral',
  })
  return updated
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
}
