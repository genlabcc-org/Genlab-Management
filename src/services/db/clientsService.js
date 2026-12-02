import { supabase } from '../supabase.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

export function subscribeClients(onData, onError) {
  return subscribeTable(TABLES.clients, { onData, onError })
}

export async function createClient(data) {
  const id = crypto.randomUUID()
  const nowIso = new Date().toISOString()
  const payload = { ...data, ...createdStamp() }

  assertOk(
    await supabase.from(TABLES.clients).insert({
      id,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.clients)
  return { ...payload, id }
}

export async function updateClient(id, patch) {
  await patchRow(TABLES.clients, id, patch)
}

export async function deleteClient(id) {
  assertOk(await supabase.from(TABLES.clients).delete().eq('id', id))
  notifyTable(TABLES.clients)
}
