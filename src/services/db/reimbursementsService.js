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

const LOCAL_KEY = 'genlab_reimbursements_v1'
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
    /* ignore storage quota errors */
  }
  localListeners.forEach((fn) => fn(list))
}

function formatInrLabel(amount) {
  const num = Number(amount)
  if (!Number.isFinite(num)) return ''
  return `₹${num.toLocaleString('en-IN')}`
}

/** Subscribes to reimbursement claims with automatic localStorage fallback if table is not yet migrated. */
export function subscribeReimbursements(onData, onError) {
  let usingLocal = false
  const localCb = (rows) => onData(rows)

  const unsubDb = subscribeTable(TABLES.reimbursements, {
    onData: (rows) => {
      usingLocal = false
      onData(rows)
    },
    onError: (err) => {
      if (isMissingTableError(err)) {
        usingLocal = true
        localListeners.add(localCb)
        onData(readLocal())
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

export async function createReimbursement(data) {
  const id = crypto.randomUUID()
  const nowIso = new Date().toISOString()
  const payload = {
    ...data,
    status: data.status || 'pending',
    ...createdStamp(),
  }

  const { error } = await supabase.from(TABLES.reimbursements).insert({
    id,
    data: payload,
    created_at: nowIso,
    updated_at: nowIso,
  })

  if (error) {
    if (isMissingTableError(error)) {
      const created = { ...payload, id }
      writeLocal([created, ...readLocal()])
      logActivity({
        action: 'Submitted reimbursement',
        module: 'Reimbursements',
        target: `${payload.category || 'Expense'} · ${formatInrLabel(payload.amount)}`,
        details: [payload.employeeName || payload.submittedByName, payload.purpose]
          .filter(Boolean)
          .join(' · '),
        tone: 'success',
      })
      return created
    }
    assertOk({ error })
  }

  notifyTable(TABLES.reimbursements)
  logActivity({
    action: 'Submitted reimbursement',
    module: 'Reimbursements',
    target: `${payload.category || 'Expense'} · ${formatInrLabel(payload.amount)}`,
    details: [payload.employeeName || payload.submittedByName, payload.purpose]
      .filter(Boolean)
      .join(' · '),
    tone: 'success',
  })
  return { ...payload, id }
}

export async function updateReimbursement(id, patch) {
  let updated
  try {
    updated = await patchRow(TABLES.reimbursements, id, patch)
  } catch (err) {
    if (isMissingTableError(err)) {
      const next = readLocal().map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
      )
      writeLocal(next)
      updated = next.find((item) => item.id === id) || null
    } else {
      throw err
    }
  }

  const statusChanged = typeof patch.status === 'string'
  logActivity({
    action: statusChanged
      ? `Marked reimbursement ${patch.status}`
      : 'Updated reimbursement',
    module: 'Reimbursements',
    target: `${updated?.category || 'Expense'} · ${formatInrLabel(updated?.amount)}`,
    details: updated?.employeeName || updated?.submittedByName || updated?.purpose || '',
    tone: patch.status === 'rejected' ? 'danger' : patch.status === 'paid' ? 'success' : undefined,
  })
  return updated
}

export async function deleteReimbursement(id) {
  const { data: existingRow, error: readErr } = await supabase
    .from(TABLES.reimbursements)
    .select('data')
    .eq('id', id)
    .maybeSingle()

  if (readErr && isMissingTableError(readErr)) {
    const current = readLocal()
    const existing = current.find((item) => item.id === id)
    writeLocal(current.filter((item) => item.id !== id))
    logActivity({
      action: 'Deleted reimbursement',
      module: 'Reimbursements',
      target: existing
        ? `${existing.category || 'Expense'} · ${formatInrLabel(existing.amount)}`
        : id,
      details: existing?.employeeName || existing?.submittedByName || '',
      tone: 'danger',
    })
    return
  }

  assertOk(await supabase.from(TABLES.reimbursements).delete().eq('id', id))
  notifyTable(TABLES.reimbursements)
  const existing = existingRow?.data
  logActivity({
    action: 'Deleted reimbursement',
    module: 'Reimbursements',
    target: existing
      ? `${existing.category || 'Expense'} · ${formatInrLabel(existing.amount)}`
      : id,
    details: existing?.employeeName || existing?.submittedByName || '',
    tone: 'danger',
  })
}
