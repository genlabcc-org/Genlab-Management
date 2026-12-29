import { supabase } from '../supabase.js'
import { notifyEmployeesAnnouncement } from '../pushNotifications.js'
import { logActivity } from './activityLogsService.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  mergeRow,
  notifyTable,
  patchRow,
  subscribeTable,
  updatedStamp,
} from './supabaseDb.js'

export const ANNOUNCEMENT_OWNER_UID = '__announcement__'
const ANNOUNCEMENT_ID_PREFIX = 'ann_'

export function isAnnouncementRow(row) {
  if (!row) return false
  return (
    row.kind === 'announcement' ||
    row.owner_uid === ANNOUNCEMENT_OWNER_UID ||
    row.ownerUid === ANNOUNCEMENT_OWNER_UID ||
    String(row.id || '').startsWith(ANNOUNCEMENT_ID_PREFIX)
  )
}

function normalizeAnnouncement(row) {
  if (!isAnnouncementRow(row)) return null
  return {
    id: row.id,
    kind: 'announcement',
    title: String(row.title || '').trim(),
    message: String(row.message || '').trim(),
    priority: row.priority || 'normal',
    audience: row.audience || 'all',
    audienceLabel: row.audienceLabel || 'All employees',
    active: row.active !== false,
    createdByName: row.createdByName || 'Admin',
    createdByEmail: row.createdByEmail || '',
    seenBy: row.seenBy && typeof row.seenBy === 'object' ? row.seenBy : {},
    popupDismissedBy:
      row.popupDismissedBy && typeof row.popupDismissedBy === 'object' ? row.popupDismissedBy : {},
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  }
}

export function subscribeAnnouncements(onData, onError) {
  return subscribeTable(TABLES.tasks, {
    filter: { column: 'owner_uid', value: ANNOUNCEMENT_OWNER_UID },
    onData: (rows) => onData(rows.map(normalizeAnnouncement).filter(Boolean)),
    onError,
  })
}

export async function createAnnouncement(data) {
  const id = `${ANNOUNCEMENT_ID_PREFIX}${crypto.randomUUID()}`
  const nowIso = new Date().toISOString()
  const payload = {
    kind: 'announcement',
    ownerUid: ANNOUNCEMENT_OWNER_UID,
    title: String(data.title || '').trim(),
    message: String(data.message || '').trim(),
    priority: data.priority || 'normal',
    audience: data.audience || 'all',
    audienceLabel: data.audienceLabel || 'All employees',
    active: data.active !== false,
    createdByName: String(data.createdByName || 'Admin').trim(),
    createdByEmail: String(data.createdByEmail || '').trim(),
    seenBy: {},
    popupDismissedBy: {},
    ...createdStamp(),
  }

  assertOk(
    await supabase.from(TABLES.tasks).insert({
      id,
      owner_uid: ANNOUNCEMENT_OWNER_UID,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.tasks)
  if (payload.active) notifyEmployeesAnnouncement({ ...payload, id })
  logActivity({
    action: 'Published announcement',
    module: 'Announcements',
    target: payload.title || 'Announcement',
    details: [payload.audienceLabel, payload.priority !== 'normal' ? payload.priority : '']
      .filter(Boolean)
      .join(' · '),
    tone: payload.priority === 'urgent' ? 'danger' : payload.priority === 'important' ? 'warning' : 'info',
  })
  return { ...payload, id }
}

export async function updateAnnouncement(id, patch) {
  const updated = await patchRow(TABLES.tasks, id, patch)
  logActivity({
    action: 'Updated announcement',
    module: 'Announcements',
    target: updated?.title || patch.title || id,
    details: updated?.audienceLabel || '',
  })
  return updated
}

export async function markAnnouncementViewerState(
  id,
  viewerKeyOrKeys,
  { seen = false, dismissed = false },
) {
  const keys = (Array.isArray(viewerKeyOrKeys) ? viewerKeyOrKeys : [viewerKeyOrKeys])
    .map((k) => String(k || '').trim())
    .filter(Boolean)
  const uniqueKeys = [...new Set(keys)]
  if (!id || uniqueKeys.length === 0) return

  const now = Date.now()
  await mergeRow(TABLES.tasks, id, (current) => {
    if (!current) return null
    const nextSeen = { ...(current.seenBy || {}) }
    const nextDismissed = { ...(current.popupDismissedBy || {}) }
    let changed = false

    uniqueKeys.forEach((k) => {
      if (seen && !nextSeen[k]) {
        nextSeen[k] = now
        changed = true
      }
      if ((dismissed || seen) && !nextDismissed[k]) {
        nextDismissed[k] = now
        changed = true
      }
    })

    if (!changed) return null
    return {
      ...current,
      seenBy: nextSeen,
      popupDismissedBy: nextDismissed,
      ...updatedStamp(),
    }
  })
  notifyTable(TABLES.tasks)
}

export async function deleteAnnouncement(id) {
  const { data: existingRow } = await supabase
    .from(TABLES.tasks)
    .select('data')
    .eq('id', id)
    .maybeSingle()
  assertOk(await supabase.from(TABLES.tasks).delete().eq('id', id))
  notifyTable(TABLES.tasks)
  logActivity({
    action: 'Deleted announcement',
    module: 'Announcements',
    target: existingRow?.data?.title || id,
    tone: 'danger',
  })
}
