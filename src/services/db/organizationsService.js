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
      logActivity({
        action: 'Created organization',
        module: 'Organizations',
        target: payload.name,
        details: payload.location || payload.email || '',
        tone: 'success',
      })
      return created
    }
    assertOk({ error })
  }

  notifyTable(TABLES.organizations)
  logActivity({
    action: 'Created organization',
    module: 'Organizations',
    target: payload.name,
    details: payload.location || payload.email || '',
    tone: 'success',
  })
  return { id, ...payload }
}

export async function updateOrganization(id, patch) {
  try {
    const updated = await patchRow(TABLES.organizations, id, patch)
    logActivity({
      action: 'Updated organization',
      module: 'Organizations',
      target: updated?.name || patch.name || id,
      details: updated?.location || '',
    })
    return { id, ...updated }
  } catch (err) {
    if (isMissingTableError(err)) {
      const next = readLocal().map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
      )
      writeLocal(next)
      const found = next.find((item) => item.id === id) || null
      logActivity({
        action: 'Updated organization',
        module: 'Organizations',
        target: found?.name || patch.name || id,
        details: found?.location || '',
      })
      return found
    }
    throw err
  }
}

export async function deleteOrganization(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.organizations)
    .select('data')
    .eq('id', id)
    .maybeSingle()
  let orgName = existingRow?.data?.name || ''

  const { error } = await supabase.from(TABLES.organizations).delete().eq('id', id)
  if (error) {
    if (isMissingTableError(error)) {
      const list = readLocal()
      orgName = orgName || list.find((i) => i.id === id)?.name || ''
      writeLocal(list.filter((item) => item.id !== id))
      logActivity({
        action: 'Deleted organization',
        module: 'Organizations',
        target: orgName || id,
        tone: 'danger',
      })
      return
    }
    assertOk({ error })
  }
  notifyTable(TABLES.organizations)
  logActivity({
    action: 'Deleted organization',
    module: 'Organizations',
    target: orgName || id,
    tone: 'danger',
  })
}
