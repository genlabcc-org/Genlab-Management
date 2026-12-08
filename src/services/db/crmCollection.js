import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
import { assertOk, createdStamp, notifyTable, patchRow, subscribeTable } from './supabaseDb.js'

function isMissingTableError(err) {
  const code = String(err?.code || '')
  const msg = String(err?.message || '')
  return code === 'PGRST205' || code === '42P01' || /could not find the table/i.test(msg)
}

function readLocal(key) {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal(key, list, listeners) {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* ignore storage quota errors */
  }
  listeners.forEach((fn) => fn(list))
}

/**
 * Shared Supabase CRUD + localStorage fallback factory for CRM tables (leads, deals).
 */
export function createCrmCollectionService({ table, localKey, singularLabel, moduleName }) {
  const localListeners = new Set()

  const subscribe = (onData, onError) => {
    let usingLocal = false
    const localCb = (rows) => onData(rows)

    const unsubDb = subscribeTable(table, {
      onData: (rows) => {
        usingLocal = false
        onData(rows)
      },
      onError: (err) => {
        if (isMissingTableError(err)) {
          usingLocal = true
          localListeners.add(localCb)
          onData(readLocal(localKey))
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

  const create = async (data) => {
    const id = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const payload = { ...data, ...createdStamp() }

    const { error } = await supabase.from(table).insert({
      id,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    })

    if (error) {
      if (isMissingTableError(error)) {
        const created = { ...payload, id }
        writeLocal(localKey, [created, ...readLocal(localKey)], localListeners)
        logActivity({
          action: `Created ${singularLabel}`,
          module: moduleName,
          target: data.companyName || data.clientName || singularLabel,
          details: [data.organization, data.status].filter(Boolean).join(' · '),
          tone: 'success',
        })
        return created
      }
      assertOk({ error })
    }

    notifyTable(table)
    logActivity({
      action: `Created ${singularLabel}`,
      module: moduleName,
      target: data.companyName || data.clientName || singularLabel,
      details: [data.organization, data.status].filter(Boolean).join(' · '),
      tone: 'success',
    })
    return { ...payload, id }
  }

  const update = async (id, patch) => {
    let updated
    try {
      updated = await patchRow(table, id, patch)
    } catch (err) {
      if (isMissingTableError(err)) {
        const next = readLocal(localKey).map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
        )
        writeLocal(localKey, next, localListeners)
        updated = next.find((item) => item.id === id) || null
      } else {
        throw err
      }
    }
    logActivity({
      action: `Updated ${singularLabel}`,
      module: moduleName,
      target: updated?.companyName || updated?.clientName || patch.companyName || patch.clientName || id,
      details: updated?.status || patch.status || '',
    })
    return updated
  }

  const remove = async (id) => {
    const { data: existingRow, error: readErr } = await supabase
      .from(table)
      .select('data')
      .eq('id', id)
      .maybeSingle()

    if (readErr && isMissingTableError(readErr)) {
      const current = readLocal(localKey)
      const existing = current.find((item) => item.id === id)
      writeLocal(
        localKey,
        current.filter((item) => item.id !== id),
        localListeners,
      )
      logActivity({
        action: `Deleted ${singularLabel}`,
        module: moduleName,
        target: existing?.companyName || existing?.clientName || id,
        tone: 'danger',
      })
      return
    }

    assertOk(await supabase.from(table).delete().eq('id', id))
    notifyTable(table)
    logActivity({
      action: `Deleted ${singularLabel}`,
      module: moduleName,
      target: existingRow?.data?.companyName || existingRow?.data?.clientName || id,
      tone: 'danger',
    })
  }

  return { subscribe, create, update, remove }
}
