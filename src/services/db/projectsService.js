import { supabase } from '../supabase.js'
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
  return { ...payload, id }
}

export async function updateProject(id, patch) {
  await patchRow(TABLES.projects, id, patch)
}

export async function deleteProject(id) {
  assertOk(await supabase.from(TABLES.projects).delete().eq('id', id))
  notifyTable(TABLES.projects)
}
