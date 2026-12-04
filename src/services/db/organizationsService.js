import { supabase } from '../supabase.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

const LOCAL_KEY = 'genlab_organizations_v1'
const localListeners = new Set()

function isMissingTableError(err) {
  const code = String(err?.code || '')
  const msg = String(err?.message || '')
  return code === 'PGRST205' || code === '42P01' || /could not find the table/i.test(msg)
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal(list) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list))
  } catch {
    /* ignore quota errors */
  }
  localListeners.forEach((fn) => fn(list))
}

function sortOrgs(rows) {
  return [...rows].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
}

export function subscribeOrganizations(onData, onError) {
  let usingLocal = false
  const localCb = (rows) => onData(sortOrgs(rows))

  const unsubDb = subscribeTable(TABLES.organizations, {
    onData: (rows) => {
      usingLocal = false
      onData(sortOrgs(rows))
    },
    onError: (err) => {
      if (isMissingTableError(err)) {
        usingLocal = true
        localListeners.add(localCb)
        onData(sortOrgs(readLocal()))
      } else {
        onError?.(err)
      }
    },
  })

  return () => {
    unsubDb()
    if (usingLocal) localListeners.delete(localCb)
  }
}

export async function createOrganization(input) {
  const id = crypto.randomUUID()
  const payload = {
    name: String(input.name || '').trim(),
    email: String(input.email || '').trim(),
    phone: String(input.phone || '').trim(),
    location: String(input.location || '').trim(),
    notes: String(input.notes || '').trim(),
    ...createdStamp(),
  }

  const { error } = await supabase.from(TABLES.organizations).insert({
    id,
    data: payload,
    updated_at: new Date().toISOString(),
  })

  if (error) {
    if (isMissingTableError(error)) {
      const created = { id, ...payload }
      writeLocal([...readLocal(), created])
      return created
    }
    assertOk({ error })
  }

  notifyTable(TABLES.organizations)
  return { id, ...payload }
}

export async function updateOrganization(id, patch) {
  try {
    const updated = await patchRow(TABLES.organizations, id, patch)
    return { id, ...updated }
  } catch (err) {
    if (isMissingTableError(err)) {
      const next = readLocal().map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
      )
      writeLocal(next)
      return next.find((item) => item.id === id) || null
    }
    throw err
  }
}

export async function deleteOrganization(id) {
  const { error } = await supabase.from(TABLES.organizations).delete().eq('id', id)
  if (error) {
    if (isMissingTableError(error)) {
      writeLocal(readLocal().filter((item) => item.id !== id))
      return
    }
    assertOk({ error })
  }
  notifyTable(TABLES.organizations)
}
