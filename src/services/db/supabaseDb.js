/**
 * Shared Supabase data-store helpers.
 * Firebase is used strictly for Authentication; all application data lives in Supabase.
 *
 * Tables (see supabase/schema.sql)
 * ────────────────────────────────
 *  users       id = Firebase uid
 *  employees   id = uuid, indexed code/email/device_person_id, payload in data jsonb
 *  attendance  id = '{date}_{employeeId}', indexed date & employee_id, payload in data jsonb
 *  company_holidays  one row per date, shared by all employees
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
  holidays: 'company_holidays',
  projects: 'projects',
  clients: 'clients',
  organizations: 'organizations',
  activityLogs: 'activity_logs',
  catalogItems: 'catalog_items',
  leads: 'leads',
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
  notifyTable(table, { id, data: result.data })
  return result.data
}

// Shared table subscription stores keyed by table + equality filter.
// Multiple components listening to the same table share ONE Realtime channel,
// ONE cached array, and ONE fetch (cutting duplicate egress & re-fetches on navigation).
const tableStores = new Map()
const STORE_IDLE_TTL_MS = 60_000
const VISIBILITY_REFRESH_COOLDOWN_MS = 5 * 60 * 1000
const TINY_FEED_POLL_MS = 60_000

let channelSeq = 0

function storeKey(table, filter, source = table) {
  if (source !== table) return `${source}::all`
  if (filter?.column && filter.value !== undefined) {
    return `${table}::${filter.column}=${String(filter.value)}`
  }
  return `${table}::all`
}

function rowMatchesFilter(rawRow, filter) {
  if (!filter?.column || filter.value === undefined) return true
  if (!rawRow) return false
  return String(rawRow[filter.column] ?? '') === String(filter.value)
}

function shouldPollFallback(table, filter) {
  // Only tiny notification feeds need a slow fallback poll; Realtime handles everything else.
  if (table === TABLES.leaveRequests || table === TABLES.holidays) return true
  if (table === TABLES.tasks && filter?.column === 'owner_uid' && filter.value === '__announcement__') {
    return true
  }
  return false
}

function getOrCreateStore(table, filter, source = table) {
  const key = storeKey(table, filter, source)
  const existing = tableStores.get(key)
  if (existing) {
    if (existing.cleanupTimer !== null) {
      window.clearTimeout(existing.cleanupTimer)
      existing.cleanupTimer = null
    }
    return existing
  }

  const store = {
    key,
    table,
    filter: filter?.column && filter.value !== undefined ? { ...filter } : null,
    subscribers: new Set(),
    rows: null,
    hasLoaded: false,
    inFlight: false,
    pendingRefetch: false,
    lastFetchedAt: 0,
    cleanupTimer: null,
    notifyTimer: null,
    pollTimer: null,
    channel: null,
    onVisibility: null,
  }

  const emitData = () => {
    const snapshot = store.rows || []
    store.subscribers.forEach((sub) => {
      try {
        sub.onData(snapshot)
      } catch {
        /* isolate subscriber errors */
      }
    })
  }

  const emitError = (err) => {
    store.subscribers.forEach((sub) => {
      try {
        sub.onError?.(err)
      } catch {
        /* isolate subscriber errors */
      }
    })
  }

  store.fetchRows = async () => {
    if (store.subscribers.size === 0 && store.cleanupTimer !== null) return
    if (store.inFlight) {
      store.pendingRefetch = true
      return
    }
    store.inFlight = true
    try {
      let query = supabase.from(source).select('*')
      if (store.filter) {
        query = query.eq(store.filter.column, store.filter.value)
      }
      const { data, error } = await query
      if (error) {
        emitError(error)
      } else {
        store.rows = (data || []).map(fromRow)
        store.hasLoaded = true
        store.lastFetchedAt = Date.now()
        emitData()
      }
    } catch (err) {
      emitError(err)
    } finally {
      store.inFlight = false
      if (store.pendingRefetch && store.subscribers.size > 0) {
        store.pendingRefetch = false
        store.fetchRows()
      }
    }
  }

  store.scheduleRefetch = () => {
    if (store.notifyTimer !== null) return
    store.notifyTimer = window.setTimeout(() => {
      store.notifyTimer = null
      if (store.subscribers.size > 0) store.fetchRows()
    }, 120)
  }

  store.applyLocalPatch = (id, nextData) => {
    if (!store.hasLoaded || !Array.isArray(store.rows)) return false
    const idx = store.rows.findIndex((r) => r.id === id)
    if (idx === -1) return false
    const updated = { ...store.rows[idx], ...nextData, id }
    store.rows = [...store.rows.slice(0, idx), updated, ...store.rows.slice(idx + 1)]
    emitData()
    return true
  }

  store.applyRealtimeEvent = (payload) => {
    if (!store.hasLoaded || !Array.isArray(store.rows)) {
      store.scheduleRefetch()
      return
    }
    const eventType = payload?.eventType
    if (eventType === 'DELETE') {
      const oldId = payload?.old?.id
      if (!oldId) {
        store.scheduleRefetch()
        return
      }
      const next = store.rows.filter((r) => r.id !== oldId)
      if (next.length !== store.rows.length) {
        store.rows = next
        emitData()
      }
      return
    }

    if ((eventType === 'INSERT' || eventType === 'UPDATE') && payload?.new?.id) {
      const matches = rowMatchesFilter(payload.new, store.filter)
      const mapped = fromRow(payload.new)
      const idx = store.rows.findIndex((r) => r.id === mapped.id)

      if (!matches) {
        if (idx !== -1) {
          store.rows = [...store.rows.slice(0, idx), ...store.rows.slice(idx + 1)]
          emitData()
        }
        return
      }

      if (idx === -1) {
        store.rows = [mapped, ...store.rows]
      } else {
        store.rows = [...store.rows.slice(0, idx), mapped, ...store.rows.slice(idx + 1)]
      }
      emitData()
      return
    }

    store.scheduleRefetch()
  }

  // Refresh when returning to a tab only if data is stale (> 5 min old).
  store.onVisibility = () => {
    if (
      document.visibilityState === 'visible' &&
      store.subscribers.size > 0 &&
      Date.now() - store.lastFetchedAt >= VISIBILITY_REFRESH_COOLDOWN_MS
    ) {
      store.fetchRows()
    }
  }
  document.addEventListener('visibilitychange', store.onVisibility)

  if (shouldPollFallback(table, store.filter)) {
    store.pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && store.subscribers.size > 0) {
        store.fetchRows()
      }
    }, TINY_FEED_POLL_MS)
  }

  // Single Realtime channel per (table, filter) using incremental row deltas.
  channelSeq += 1
  const channelName = `realtime:${table}:${store.filter?.column || 'all'}:${store.filter?.value || 'all'}:${channelSeq}`
  const pgFilter = { event: '*', schema: 'public', table }

  store.channel = supabase
    .channel(channelName)
    .on('postgres_changes', pgFilter, (payload) => {
      store.applyRealtimeEvent(payload)
    })
    .subscribe()

  tableStores.set(key, store)
  return store
}

function teardownStore(store) {
  if (store.cleanupTimer !== null) window.clearTimeout(store.cleanupTimer)
  if (store.notifyTimer !== null) window.clearTimeout(store.notifyTimer)
  if (store.pollTimer !== null) window.clearInterval(store.pollTimer)
  if (store.onVisibility) document.removeEventListener('visibilitychange', store.onVisibility)
  if (store.channel) supabase.removeChannel(store.channel)
  tableStores.delete(store.key)
}

export function notifyTable(table, patchedRow = null) {
  tableStores.forEach((store) => {
    if (store.table !== table) return
    if (patchedRow?.id && patchedRow?.data && store.applyLocalPatch(patchedRow.id, patchedRow.data)) {
      return
    }
    if (store.subscribers.size > 0) {
      store.scheduleRefetch()
    } else {
      // Invalidate idle cache so next subscriber fetches fresh rows.
      store.hasLoaded = false
      store.rows = null
    }
  })
}

/**
 * Live listener for a Supabase table (with optional equality filter).
 * Deduplicates concurrent subscribers, caches across short route transitions,
 * and patches Realtime events incrementally to minimize Supabase egress.
 * `source` reads the rows from a view of the table; live changes still come from the table.
 */
export function subscribeTable(table, { filter, source, onData, onError } = {}) {
  const store = getOrCreateStore(table, filter, source)
  const sub = { onData, onError }
  store.subscribers.add(sub)

  if (store.hasLoaded && Array.isArray(store.rows)) {
    onData(store.rows)
    if (Date.now() - store.lastFetchedAt >= VISIBILITY_REFRESH_COOLDOWN_MS) {
      store.fetchRows()
    }
  } else {
    store.fetchRows()
  }

  return () => {
    store.subscribers.delete(sub)
    if (store.subscribers.size === 0) {
      store.cleanupTimer = window.setTimeout(() => {
        if (store.subscribers.size === 0) teardownStore(store)
      }, STORE_IDLE_TTL_MS)
    }
  }
}
