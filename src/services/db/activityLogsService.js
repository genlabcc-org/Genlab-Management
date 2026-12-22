import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'
import { TABLES, notifyTable, subscribeTable } from './supabaseDb.js'

const LOCAL_KEY = 'genlab_activity_logs_v1'
const MAX_LOCAL_LOGS = 250
export const ACTIVITY_LOG_RETENTION_DAYS = 7
const RETENTION_MS = ACTIVITY_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
const PRUNE_COOLDOWN_MS = 10 * 60 * 1000
const localListeners = new Set()

let lastPrunedAt = 0
let pruneInFlight = null

function isMissingTableError(err) {
  const code = String(err?.code || '')
  const msg = String(err?.message || '')
  return code === 'PGRST205' || code === '42P01' || /could not find the table/i.test(msg)
}

function logTimeMs(row) {
  const raw = row?.timestamp ?? row?.createdAt
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw) {
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function isWithinRetention(row, cutoffMs = Date.now() - RETENTION_MS) {
  const ts = logTimeMs(row)
  return ts === 0 || ts >= cutoffMs
}

function filterRecent(rows) {
  const cutoffMs = Date.now() - RETENTION_MS
  return rows.filter((row) => isWithinRetention(row, cutoffMs))
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    const recent = filterRecent(parsed)
    if (recent.length !== parsed.length) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(recent))
    }
    return recent
  } catch {
    return []
  }
}

function writeLocal(list) {
  const trimmed = filterRecent(list).slice(0, MAX_LOCAL_LOGS)
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(trimmed))
  } catch {
    /* ignore storage quota errors */
  }
  localListeners.forEach((fn) => fn(trimmed))
}

function sortNewest(rows) {
  return [...rows].sort((a, b) => logTimeMs(b) - logTimeMs(a))
}

/**
 * Deletes activity logs older than 7 days from Supabase (and local fallback storage).
 * Throttled so frequent writes don't spam delete queries; never throws.
 */
export function pruneOldActivityLogs({ force = false, expiredIds = [] } = {}) {
  const now = Date.now()
  if (!force && expiredIds.length === 0 && now - lastPrunedAt < PRUNE_COOLDOWN_MS) {
    return Promise.resolve()
  }
  if (pruneInFlight && expiredIds.length === 0) return pruneInFlight

  lastPrunedAt = now
  const cutoffIso = new Date(now - RETENTION_MS).toISOString()

  const run = async () => {
    try {
      const { error } = await supabase
        .from(TABLES.activityLogs)
        .delete()
        .lt('created_at', cutoffIso)

      if (error && isMissingTableError(error)) {
        readLocal()
        return
      }

      if (expiredIds.length > 0) {
        await supabase.from(TABLES.activityLogs).delete().in('id', expiredIds)
      }

      if (!error) notifyTable(TABLES.activityLogs)
    } catch {
      /* background cleanup must never block the UI */
    }
  }

  const promise = run().finally(() => {
    if (pruneInFlight === promise) pruneInFlight = null
  })
  pruneInFlight = promise
  return promise
}

export function subscribeActivityLogs(onData, onError) {
  let usingLocal = false
  const localCb = (rows) => onData(sortNewest(filterRecent(rows)))

  pruneOldActivityLogs({ force: true })

  const unsubDb = subscribeTable(TABLES.activityLogs, {
    onData: (rows) => {
      usingLocal = false
      const cutoffMs = Date.now() - RETENTION_MS
      const recent = []
      const expiredIds = []
      rows.forEach((row) => {
        if (isWithinRetention(row, cutoffMs)) {
          recent.push(row)
        } else if (row?.id) {
          expiredIds.push(row.id)
        }
      })
      if (expiredIds.length > 0) {
        pruneOldActivityLogs({ force: true, expiredIds })
      }
      onData(sortNewest(recent))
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
 * Automatically prunes entries older than 7 days in the background.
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
      created_at: new Date(now).toISOString(),
      updated_at: new Date(now).toISOString(),
    })

    if (error) {
      if (isMissingTableError(error)) {
        writeLocal([{ id, ...payload }, ...readLocal()])
      }
      return
    }

    notifyTable(TABLES.activityLogs)
    pruneOldActivityLogs()
  } catch {
    /* audit logging must never disrupt the user's primary action */
  }
}
