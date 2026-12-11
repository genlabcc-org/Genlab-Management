import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useEmployees } from '../context/EmployeesContext.jsx'
import { useAnnouncements } from './useCollections.js'
import { markAnnouncementViewerState } from '../services/db/announcementsService.js'

function matchesAudience(announcement, employee) {
  const audience = String(announcement?.audience || 'all').trim()
  if (!audience || audience === 'all') return true
  if (!employee) return false
  if (audience.startsWith('org:')) {
    const orgId = audience.slice(4)
    if (employee.organizationId && employee.organizationId === orgId) return true
    const labelKey = String(announcement.audienceLabel || '').trim().toLowerCase()
    return Boolean(labelKey && String(employee.organization || '').trim().toLowerCase() === labelKey)
  }
  if (audience.startsWith('name:')) {
    return String(employee.organization || '').trim().toLowerCase() === audience.slice(5)
  }
  return true
}

/**
 * Tracks active announcements targeted at the signed-in employee:
 *  - `unreadAnnouncements`: shown in the Topbar notification bell.
 *  - `popupQueue`: unseen announcements that have not yet been dismissed as a popup.
 */
export function useEmployeeAnnouncements() {
  const { user, isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { announcements, loading } = useAnnouncements()

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) => String(e.email || '').trim().toLowerCase() === email)
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    return nameKey
      ? employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
      : null
  }, [employees, user?.email, user?.name])

  const viewerKey = me?.id || user?.id || ''

  const targeted = useMemo(() => {
    if (!isEmployeeRole || !viewerKey) return []
    return announcements.filter((ann) => ann.active !== false && matchesAudience(ann, me))
  }, [announcements, isEmployeeRole, viewerKey, me])

  const unreadAnnouncements = useMemo(
    () => targeted.filter((ann) => !ann.seenBy?.[viewerKey]),
    [targeted, viewerKey],
  )

  const popupQueue = useMemo(
    () =>
      targeted.filter(
        (ann) => !ann.seenBy?.[viewerKey] && !ann.popupDismissedBy?.[viewerKey],
      ),
    [targeted, viewerKey],
  )

  const markAnnouncementSeen = useCallback(
    async (announcement) => {
      if (!announcement?.id || !viewerKey) return
      if (announcement.seenBy?.[viewerKey] && announcement.popupDismissedBy?.[viewerKey]) return
      try {
        await markAnnouncementViewerState(announcement.id, viewerKey, {
          seen: true,
          dismissed: true,
        })
      } catch {
        // Ignore transient write errors
      }
    },
    [viewerKey],
  )

  const dismissAnnouncementPopup = useCallback(
    async (announcement) => {
      if (!announcement?.id || !viewerKey) return
      if (announcement.popupDismissedBy?.[viewerKey]) return
      try {
        await markAnnouncementViewerState(announcement.id, viewerKey, {
          seen: false,
          dismissed: true,
        })
      } catch {
        // Ignore transient write errors
      }
    },
    [viewerKey],
  )

  const markAllAnnouncementsSeen = useCallback(async () => {
    if (!viewerKey || unreadAnnouncements.length === 0) return
    await Promise.all(
      unreadAnnouncements.map((ann) =>
        markAnnouncementViewerState(ann.id, viewerKey, { seen: true, dismissed: true }).catch(
          () => {},
        ),
      ),
    )
  }, [viewerKey, unreadAnnouncements])

  return {
    announcements: targeted,
    unreadAnnouncements,
    unreadAnnouncementCount: unreadAnnouncements.length,
    popupQueue,
    loading,
    markAnnouncementSeen,
    dismissAnnouncementPopup,
    markAllAnnouncementsSeen,
  }
}
