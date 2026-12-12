import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useEmployees } from '../context/EmployeesContext.jsx'
import { useAnnouncements } from './useCollections.js'
import { markAnnouncementViewerState } from '../services/db/announcementsService.js'
import { TABLES, notifyTable } from '../services/db/supabaseDb.js'

function normalizeOrg(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

function matchesAudience(announcement, employee) {
  const audience = String(announcement?.audience || 'all').trim()
  if (!audience || audience === 'all') return true
  if (!employee) return false
  if (audience.startsWith('org:')) {
    const orgId = audience.slice(4)
    if (employee.organizationId && employee.organizationId === orgId) return true
    const labelKey = normalizeOrg(announcement.audienceLabel)
    return Boolean(labelKey && normalizeOrg(employee.organization) === labelKey)
  }
  if (audience.startsWith('name:')) {
    const targetKey = normalizeOrg(audience.slice(5))
    return Boolean(targetKey && normalizeOrg(employee.organization) === targetKey)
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
  const { employees, loading: employeesLoading } = useEmployees()
  const { announcements, loading: announcementsLoading } = useAnnouncements()
  const [optimistic, setOptimistic] = useState({})

  // Refresh announcements immediately when switching into the employee portal.
  useEffect(() => {
    if (isEmployeeRole) {
      notifyTable(TABLES.tasks)
    }
  }, [isEmployeeRole])

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) =>
        [e.email, e.personalEmail].some(
          (addr) => String(addr || '').trim().toLowerCase() === email,
        ),
      )
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    return nameKey
      ? employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
      : null
  }, [employees, user?.email, user?.name])

  const viewerKeys = useMemo(
    () => [...new Set([me?.id, user?.id].map((k) => String(k || '').trim()).filter(Boolean))],
    [me?.id, user?.id],
  )

  const ready = isEmployeeRole && !employeesLoading && !announcementsLoading && viewerKeys.length > 0

  const isSeen = useCallback(
    (ann) => {
      if (optimistic[ann.id]?.seen) return true
      return viewerKeys.some((k) => Boolean(ann.seenBy?.[k]))
    },
    [optimistic, viewerKeys],
  )

  const isPopupDismissed = useCallback(
    (ann) => {
      if (optimistic[ann.id]?.dismissed || optimistic[ann.id]?.seen) return true
      return viewerKeys.some((k) => Boolean(ann.popupDismissedBy?.[k] || ann.seenBy?.[k]))
    },
    [optimistic, viewerKeys],
  )

  const targeted = useMemo(() => {
    if (!ready) return []
    return announcements.filter((ann) => ann.active !== false && matchesAudience(ann, me))
  }, [ready, announcements, me])

  const unreadAnnouncements = useMemo(
    () => targeted.filter((ann) => !isSeen(ann)),
    [targeted, isSeen],
  )

  const popupQueue = useMemo(
    () => targeted.filter((ann) => !isPopupDismissed(ann)),
    [targeted, isPopupDismissed],
  )

  const markAnnouncementSeen = useCallback(
    async (announcement) => {
      if (!announcement?.id || viewerKeys.length === 0) return
      setOptimistic((prev) => ({
        ...prev,
        [announcement.id]: { seen: true, dismissed: true },
      }))
      try {
        await markAnnouncementViewerState(announcement.id, viewerKeys, {
          seen: true,
          dismissed: true,
        })
      } catch {
        // Optimistic state keeps the popup closed for this session even if offline.
      }
    },
    [viewerKeys],
  )

  const dismissAnnouncementPopup = useCallback(
    async (announcement) => {
      if (!announcement?.id || viewerKeys.length === 0) return
      setOptimistic((prev) => ({
        ...prev,
        [announcement.id]: { ...(prev[announcement.id] || {}), dismissed: true },
      }))
      try {
        await markAnnouncementViewerState(announcement.id, viewerKeys, {
          seen: false,
          dismissed: true,
        })
      } catch {
        // Optimistic state keeps the popup dismissed for this session.
      }
    },
    [viewerKeys],
  )

  const markAllAnnouncementsSeen = useCallback(async () => {
    if (viewerKeys.length === 0 || unreadAnnouncements.length === 0) return
    setOptimistic((prev) => {
      const next = { ...prev }
      unreadAnnouncements.forEach((ann) => {
        next[ann.id] = { seen: true, dismissed: true }
      })
      return next
    })
    await Promise.all(
      unreadAnnouncements.map((ann) =>
        markAnnouncementViewerState(ann.id, viewerKeys, { seen: true, dismissed: true }).catch(
          () => {},
        ),
      ),
    )
  }, [viewerKeys, unreadAnnouncements])

  return {
    announcements: targeted,
    unreadAnnouncements,
    unreadAnnouncementCount: unreadAnnouncements.length,
    popupQueue,
    loading: employeesLoading || announcementsLoading,
    markAnnouncementSeen,
    dismissAnnouncementPopup,
    markAllAnnouncementsSeen,
  }
}
