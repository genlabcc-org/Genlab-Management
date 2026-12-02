import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'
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

export async function createTask(data) {
  const id = crypto.randomUUID()
  const ownerUid = auth.currentUser?.uid || ''
  const nowIso = new Date().toISOString()
  const task = { ...data, done: false, ownerUid, ...createdStamp() }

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
  return { ...task, id }
}

export async function updateTask(id, patch) {
  await patchRow(TABLES.tasks, id, patch)
}

export async function deleteTask(id) {
  assertOk(await supabase.from(TABLES.tasks).delete().eq('id', id))
  notifyTable(TABLES.tasks)
}
