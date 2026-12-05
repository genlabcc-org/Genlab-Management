import { supabase } from '../supabase.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

export function subscribeCatalogItems(onData, onError) {
  return subscribeTable(TABLES.catalogItems, { onData, onError })
}

export async function createCatalogItem(data) {
  const id = crypto.randomUUID()
  const nowIso = new Date().toISOString()
  const payload = { ...data, ...createdStamp() }

  assertOk(
    await supabase.from(TABLES.catalogItems).insert({
      id,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.catalogItems)
  return { ...payload, id }
}

export async function updateCatalogItem(id, patch) {
  await patchRow(TABLES.catalogItems, id, patch)
}

export async function deleteCatalogItem(id) {
  assertOk(await supabase.from(TABLES.catalogItems).delete().eq('id', id))
  notifyTable(TABLES.catalogItems)
}
