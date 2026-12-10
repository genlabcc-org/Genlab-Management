/**
 * Shared Supabase data-store helpers.
 * Firebase is used strictly for Authentication; all application data lives in Supabase.
 *
 * Tables (see supabase/schema.sql)
 * ────────────────────────────────
 *  users       id = Firebase uid
 *  employees   id = uuid, indexed code/email/device_person_id, payload in data jsonb
 *  attendance  id = '{date}_{employeeId}', indexed date & employee_id, payload in data jsonb
 *  projects       id = uuid, payload in data jsonb
 *  clients        id = uuid, payload in data jsonb
 *  organizations  id = uuid, payload in data jsonb
 *  catalog_items  id = uuid, payload in data jsonb
 *  leads          id = uuid, payload in data jsonb
 *  tasks          id = uuid, indexed owner_uid, payload in data jsonb
 */
import { auth } from '../firebase.js'
import { supabase } from '../supabase.js'

export const TABLES = {
  users: 'users',
  employees: 'employees',
  attendance: 'attendance',
  projects: 'projects',
  clients: 'clients',
  organizations: 'organizations',
  activityLogs: 'activity_logs',
  catalogItems: 'catalog_items',
  leads: 'leads',
<<<<<<< Updated upstream
=======
  deals: 'deals',
  reimbursements: 'reimbursements',
>>>>>>> Stashed changes
  tasks: 'tasks',
  leaveRequests: 'leave_requests',
}

/** Supabase row ({ id, data, created_at, updated_at, ... } or flat columns) → plain app object with `id`. */
export function fromRow(row) {
  if (!row) return null
  const { data: rawData, ...rest } = row
  const payload = rawData && typeof rawData === 'object' ? rawData : {}
  const createdMs = row.created_at ? Date.parse(row.created_at) : undefined
  const updatedMs = row.updated_at ? Date.parse(row.updated_at) : undefined
  return {
    ...rest,
    ...payload,
    id: row.id,
    ...(row.date && !payload.date ? { date: row.date } : {}),
    ...(row.employee_id && !payload.employeeId ? { employeeId: row.employee_id } : {}),
    ...(row.owner_uid && !payload.ownerUid ? { ownerUid: row.owner_uid } : {}),
    ...(row.code && !payload.code ? { code: row.code } : {}),
    ...(createdMs && !payload.createdAt ? { createdAt: createdMs } : {}),
    ...(updatedMs && !payload.updatedAt ? { updatedAt: updatedMs } : {}),
  }
}

export const createdStamp = () => {
  const now = Date.now()
  return {
    createdAt: now,
    createdBy: auth.currentUser?.uid ?? null,
    updatedAt: now,
  }
}

export const updatedStamp = () => ({
  updatedAt: Date.now(),
  updatedBy: auth.currentUser?.uid ?? null,
})

/** Throws a clean Error when a Supabase query returns an error object. */
export function assertOk({ data, error }) {
  if (error) {
    const err = new Error(error.message || 'Database request failed.')
    err.code = error.code || 'supabase-error'
    err.details = error.details
    err.hint = error.hint
    throw err
  }
  return data
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Safely changes one row. `computeData(currentData | null)` returns the new `data`
 * object, or null to leave the row as it is. The write only succeeds if nobody changed the
 * row since it was read (checked with updated_at); otherwise it re-reads and recomputes.
 * This stops two edits at the same moment from silently undoing each other.
 *
 * `columns(data)` returns extra indexed columns; `insertColumns` is used only when the
 * row does not exist yet (pass null to refuse creating it).
 */
export async function mergeRow(table, id, computeData, { columns = () => ({}), insertColumns = null, attempts = 8 } = {}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const row = assertOk(
      await supabase.from(table).select('data, updated_at').eq('id', id).maybeSingle(),
    )
    if (!row && !insertColumns) {
      const err = new Error('This record no longer exists.')
      err.code = 'not-found'
      throw err
    }

    const next = computeData(row ? row.data || {} : null)
    if (!next) return { changed: false, data: row?.data || null }
    const nowIso = new Date().toISOString()

    if (row) {
      const updated = assertOk(
        await supabase
          .from(table)
          .update({ ...columns(next), data: next, updated_at: nowIso })
          .eq('id', id)
          .eq('updated_at', row.updated_at)
          .select('id'),
      )
      if (updated?.length) return { changed: true, data: next }
    } else {
      const { error } = await supabase
        .from(table)
        .insert({ id, ...insertColumns, ...columns(next), data: next, updated_at: nowIso })
      if (!error) return { changed: true, data: next }
      if (error.code !== '23505') assertOk({ error }) // 23505 = created meanwhile: retry as update
    }
    await sleep(30 * (attempt + 1) + Math.random() * 40)
  }
  throw new Error('This record kept changing while saving. Please try again.')
}

/** Merges `patch` into a row's data without losing concurrent changes. */
export async function patchRow(table, id, patch, options = {}) {
  const result = await mergeRow(
    table,
    id,
    (current) => ({ ...current, ...patch, ...updatedStamp() }),
    options,
  )
  notifyTable(table)
  return result.data
}

// Local pub/sub so mutations in the current tab immediately refresh all active subscribers
// without waiting for Realtime round-trips.
const tableListeners = new Map()

export function notifyTable(table) {
  const listeners = tableListeners.get(table)
  if (!listeners) return
  listeners.forEach((fn) => fn())
}

let channelSeq = 0

/**
 * Live listener for a Supabase table (with optional equality filter).
 * Combines initial fetch + Supabase Realtime postgres_changes + instant local mutation refresh.
 */
export function subscribeTable(table, { filter, onData, onError } = {}) {
  let active = true
  let inFlight = false
  let pendingRefetch = false

  const fetchRows = async () => {
    if (!active) return
    if (inFlight) {
      pendingRefetch = true
      return
    }
    inFlight = true
    try {
      let query = supabase.from(table).select('*')
      if (filter?.column && filter.value !== undefined) {
        query = query.eq(filter.column, filter.value)
      }
      const { data, error } = await query
      if (!active) return
      if (error) {
        onError?.(error)
      } else {
        onData((data || []).map(fromRow))
      }
    } catch (err) {
      if (active) onError?.(err)
    } finally {
      inFlight = false
      if (pendingRefetch && active) {
        pendingRefetch = false
        fetchRows()
      }
    }
  }

  // Register local mutation listener
  if (!tableListeners.has(table)) tableListeners.set(table, new Set())
  tableListeners.get(table).add(fetchRows)

  // Initial load
  fetchRows()

  // Refresh when returning to the tab (ensures fresh data even if Realtime is disabled)
  const onFocus = () => fetchRows()
  const onVisibility = () => {
    if (document.visibilityState === 'visible') fetchRows()
  }
  window.addEventListener('focus', onFocus)
  document.addEventListener('visibilitychange', onVisibility)

  // Periodic background refresh for tasks & leave requests so notifications arrive even without Realtime
  const pollTimer =
    table === TABLES.tasks || table === TABLES.leaveRequests
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') fetchRows()
        }, 20_000)
      : null

  // Live Realtime updates from other devices / tabs
  channelSeq += 1
  const channelName = `realtime:${table}:${filter?.column || 'all'}:${filter?.value || 'all'}:${channelSeq}`
  const pgFilter =
    filter?.column && filter.value !== undefined
      ? { event: '*', schema: 'public', table, filter: `${filter.column}=eq.${filter.value}` }
      : { event: '*', schema: 'public', table }

  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', pgFilter, () => {
      fetchRows()
    })
    .subscribe()

  return () => {
    active = false
    if (pollTimer !== null) window.clearInterval(pollTimer)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisibility)
    tableListeners.get(table)?.delete(fetchRows)
    supabase.removeChannel(channel)
  }
}
