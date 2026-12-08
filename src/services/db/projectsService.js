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

export function subscribeProjects(onData, onError) {
  return subscribeTable(TABLES.projects, { onData, onError })
}

export async function createProject(data) {
  const id = crypto.randomUUID()
  const nowIso = new Date().toISOString()
  const payload = { ...data, ...createdStamp() }

  assertOk(
    await supabase.from(TABLES.projects).insert({
      id,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.projects)
  logActivity({
    action: 'Created project',
    module: 'Projects',
    target: data.name || 'Project',
    details: [data.client, data.status].filter(Boolean).join(' · '),
    tone: 'success',
  })
  return { ...payload, id }
}

export async function updateProject(id, patch) {
  const updated = await patchRow(TABLES.projects, id, patch)
  logActivity({
    action: 'Updated project',
    module: 'Projects',
    target: updated?.name || patch.name || id,
    details: updated?.status || '',
  })
}

export async function deleteProject(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.projects)
    .select('data')
    .eq('id', id)
    .maybeSingle()

  const projectName = String(existingRow?.data?.name || '').trim()
  const projNameKey = projectName.toLowerCase()

  const taskRows = assertOk(await supabase.from(TABLES.tasks).select('id, data')) || []
  const relatedTaskIds = taskRows
    .filter((row) => {
      const d = row?.data || {}
      if (d.projectId === id) return true
      if (
        !d.projectId &&
        projNameKey &&
        String(d.projectName || '').trim().toLowerCase() === projNameKey
      ) {
        return true
      }
      return false
    })
    .map((row) => row.id)

  if (relatedTaskIds.length > 0) {
    for (let i = 0; i < relatedTaskIds.length; i += 100) {
      const batch = relatedTaskIds.slice(i, i + 100)
      assertOk(await supabase.from(TABLES.tasks).delete().in('id', batch))
    }
    notifyTable(TABLES.tasks)
  }

  assertOk(await supabase.from(TABLES.projects).delete().eq('id', id))
  notifyTable(TABLES.projects)

  logActivity({
    action: 'Deleted project',
    module: 'Projects',
    target: projectName || id,
    details:
      relatedTaskIds.length > 0
        ? `Deleted ${relatedTaskIds.length} related ${relatedTaskIds.length === 1 ? 'task' : 'tasks'}`
        : '',
    tone: 'danger',
  })

  return { deletedTasksCount: relatedTaskIds.length }
}
