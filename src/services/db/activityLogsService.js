import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'
import { TABLES, notifyTable, subscribeTable } from './supabaseDb.js'

const LOCAL_KEY = 'genlab_activity_logs_v1'
const MAX_LOCAL_LOGS = 250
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
  const trimmed = list.slice(0, MAX_LOCAL_LOGS)
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(trimmed))
  } catch {
    /* ignore storage quota errors */
  }
  localListeners.forEach((fn) => fn(trimmed))
}

function sortNewest(rows) {
  return [...rows].sort((a, b) => Number(b.timestamp || b.createdAt || 0) - Number(a.timestamp || a.createdAt || 0))
}

export function subscribeActivityLogs(onData, onError) {
  let usingLocal = false
  const localCb = (rows) => onData(sortNewest(rows))

  const unsubDb = subscribeTable(TABLES.activityLogs, {
    onData: (rows) => {
      usingLocal = false
      onData(sortNewest(rows))
    },
    onError: (err) => {
      if (isMissingTableError(err)) {
        usingLocal = true
        localListeners.add(localCb)
        onData(sortNewest(readLocal()))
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

/**
 * Records an audit / activity entry. Never throws so primary user actions are never blocked.
 *
 * @param {{ action: string, module: string, target?: string, details?: string, tone?: 'neutral'|'success'|'warning'|'danger' }} entry
 */
export async function logActivity({
  action,
  module = 'General',
  target = '',
  details = '',
  tone = 'neutral',
}) {
  if (!action) return
  try {
    const id = crypto.randomUUID()
    const now = Date.now()
    const current = auth.currentUser
    const actorName =
      current?.displayName ||
      (current?.email ? current.email.split('@')[0] : 'System')
    const payload = {
      action: String(action).trim(),
      module: String(module).trim(),
      target: String(target || '').trim(),
      details: String(details || '').trim(),
      tone,
      actorUid: current?.uid || null,
      actorName,
      actorEmail: current?.email || '',
      actorPhotoURL: current?.photoURL || null,
      timestamp: now,
      createdAt: now,
    }

    const { error } = await supabase.from(TABLES.activityLogs).insert({
      id,
      data: payload,
      updated_at: new Date(now).toISOString(),
    })

    if (error) {
      if (isMissingTableError(error)) {
        writeLocal([{ id, ...payload }, ...readLocal()])
      }
      return
    }

    notifyTable(TABLES.activityLogs)
  } catch {
    /* audit logging must never disrupt the user's primary action */
  }
}
