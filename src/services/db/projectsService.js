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
  assertOk(await supabase.from(TABLES.projects).delete().eq('id', id))
  notifyTable(TABLES.projects)
  logActivity({
    action: 'Deleted project',
    module: 'Projects',
    target: existingRow?.data?.name || id,
    tone: 'danger',
  })
}
