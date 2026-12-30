import { Fragment, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Bell, CalendarDays, ChevronRight, Menu, X } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import { useProjects } from '../../../hooks/useCollections.js'
import { useEmployeeTaskNotifications } from '../../../hooks/useEmployeeTaskNotifications.js'
import { useAdminLeaveNotifications } from '../../../hooks/useAdminLeaveNotifications.js'
import { useAdminMovementNotifications } from '../../../hooks/useAdminMovementNotifications.js'
import { usePushNotifications } from '../../../hooks/usePushNotifications.js'
import { NAV_ITEMS } from '../../../constants/navigation.js'
import { formatDate, formatTime12h } from '../../../utils/date.js'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './Topbar.module.css'

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** The day of an /attendance/2026-12-28 page, or ''. */
const attendanceDayOf = (pathname) =>
  pathname.match(/^\/attendance\/(\d{4}-\d{2}-\d{2})$/)?.[1] || ''

/** The calendar a day page was opened from: same month, company and team. */
function attendanceCalendarLink(day, search) {
  const params = new URLSearchParams(search)
  params.set('view', 'calendar')
  params.set('month', day.slice(0, 7))
  return `/attendance?${params}`
}

function resolveBreadcrumbs(pathname, search, isEmployeeRole, employees, projects = []) {
  if (isEmployeeRole) {
    if (pathname === '/employee-dashboard') {
      return [{ label: 'Home' }, { label: 'Dashboard' }]
    }
    if (pathname === '/employee-dashboard/attendance') {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Attendance Calendar' }]
    }
    if (pathname === '/employee-dashboard/movement') {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Movement Register' }]
    }
    if (pathname === '/employee-dashboard/leaves') {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Leaves' }]
    }
    if (pathname === '/employee-dashboard/reimbursement') {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Reimbursements' }]
    }
    if (pathname === '/employee-dashboard/projects') {
      const clientParam = new URLSearchParams(search).get('client')
      if (clientParam) {
        const clientLabel = clientParam === '__internal__' ? 'Internal' : clientParam
        return [
          { label: 'Home', to: '/employee-dashboard' },
          { label: 'Projects', to: '/employee-dashboard/projects' },
          { label: clientLabel },
        ]
      }
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Projects' }]
    }
    const empProjMatch = pathname.match(/^\/employee-dashboard\/projects\/([^/]+)$/)
    if (empProjMatch) {
      const proj = projects.find((p) => p.id === empProjMatch[1])
      const clientParam = String(proj?.client || '').trim() || '__internal__'
      const clientLabel = String(proj?.client || '').trim() || 'Internal'
      return [
        { label: 'Home', to: '/employee-dashboard' },
        { label: 'Projects', to: '/employee-dashboard/projects' },
        ...(proj
          ? [{ label: clientLabel, to: `/employee-dashboard/projects?client=${encodeURIComponent(clientParam)}` }]
          : []),
        { label: proj?.name || 'Project' },
      ]
    }
    if (pathname === '/employee-dashboard/tasks') {
      return [
        { label: 'Home', to: '/employee-dashboard' },
        { label: 'Tasks' },
        { label: 'Calendar View' },
      ]
    }
    if (pathname === '/employee-dashboard/tasks/report') {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Task Report' }]
    }
    if (pathname === '/employee-dashboard/tasks/list') {
      return [
        { label: 'Home', to: '/employee-dashboard' },
        { label: 'Tasks' },
        { label: 'Tasks List' },
      ]
    }
    if (/^\/employees\/[^/]+$/.test(pathname)) {
      return [{ label: 'Home', to: '/employee-dashboard' }, { label: 'Profile' }]
    }
  }

  const editEmpMatch = pathname.match(/^\/employees\/([^/]+)\/edit$/)
  if (editEmpMatch) {
    const emp = employees.find((e) => e.id === editEmpMatch[1])
    return [
      { label: 'People (HRM)' },
      { label: 'Employee Directory', to: '/employees' },
      { label: emp?.name || 'Employee', to: `/employees/${editEmpMatch[1]}` },
      { label: 'Edit employee' },
    ]
  }

  const empDetailMatch = pathname.match(/^\/employees\/([^/]+)$/)
  if (empDetailMatch) {
    const emp = employees.find((e) => e.id === empDetailMatch[1])
    return [
      { label: 'People (HRM)' },
      { label: 'Employee Directory', to: '/employees' },
      { label: emp?.name || 'Profile' },
    ]
  }

  const attendanceDay = attendanceDayOf(pathname)
  if (attendanceDay) {
    return [
      { label: 'People (HRM)' },
      { label: 'Attendance', to: attendanceCalendarLink(attendanceDay, search) },
      {
        label: formatDate(attendanceDay, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
      },
    ]
  }

  if (pathname === '/onboarding/employee') {
    const isOffboarding = new URLSearchParams(search).get('tab') === 'offboarding'
    return [
      { label: 'People (HRM)' },
      { label: isOffboarding ? 'Offboarding' : 'Onboarding' },
    ]
  }

  if (pathname === '/clients') {
    return [{ label: 'Sales & Clients' }, { label: 'Customer' }]
  }

  if (pathname === '/onboarding/client') {
    return [
      { label: 'Sales & Clients' },
      { label: 'Customer', to: '/clients' },
      { label: 'Add Customer' },
    ]
  }

  if (/^\/onboarding\/client\/[^/]+\/edit$/.test(pathname)) {
    return [
      { label: 'Sales & Clients' },
      { label: 'Customer', to: '/clients' },
      { label: 'Edit Customer' },
    ]
  }

  if (pathname === '/projects') {
    const clientParam = new URLSearchParams(search).get('client')
    if (clientParam) {
      const clientLabel = clientParam === '__internal__' ? 'Internal' : clientParam
      return [
        { label: 'Projects' },
        { label: 'Projects', to: '/projects' },
        { label: clientLabel },
      ]
    }
  }

  const projectDetailMatch = pathname.match(/^\/projects\/([^/]+)$/)
  if (projectDetailMatch) {
    const proj = projects.find((p) => p.id === projectDetailMatch[1])
    const clientParam = String(proj?.client || '').trim() || '__internal__'
    const clientLabel = String(proj?.client || '').trim() || 'Internal'
    return [
      { label: 'Projects' },
      { label: 'Projects', to: '/projects' },
      ...(proj
        ? [{ label: clientLabel, to: `/projects?client=${encodeURIComponent(clientParam)}` }]
        : []),
      { label: proj?.name || 'Project' },
    ]
  }

  for (const group of NAV_ITEMS) {
    const child = group.children?.find((c) => c.path === pathname)
    if (child) {
      return [{ label: group.label }, { label: child.label }]
    }
  }

  const segment = pathname.split('/').filter(Boolean).pop()
  if (!segment) return [{ label: 'Home' }, { label: 'Dashboard' }]
  const formatted = segment
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
  return [{ label: 'Home', to: '/' }, { label: formatted }]
}

function Topbar({
  onOpenMenu,
  showMenuBtn = true,
  actionsRef,
  filtersRef,
  searchRef,
  unreadAnnouncements = [],
  unreadAnnouncementCount = 0,
  onOpenAnnouncement,
  onMarkAllAnnouncementsSeen,
}) {
  const { isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { projects } = useProjects()
  const { unreadTasks, unreadCount: unreadTaskCount, markTaskSeen, markAllSeen } =
    useEmployeeTaskNotifications()
  const { unreadLeaves, unreadLeaveCount, markLeaveSeen, markAllLeavesSeen } =
    useAdminLeaveNotifications()
  const { unreadMovements, markMovementsSeen } = useAdminMovementNotifications()
  const totalUnreadCount =
    unreadTaskCount + unreadLeaveCount + unreadMovements.length + unreadAnnouncementCount

  const notifications = useMemo(() => {
    const announcementItems = unreadAnnouncements.map((ann) => ({
      kind: 'announcement',
      id: `announcement:${ann.id}`,
      rawId: ann.id,
      ts: Number(ann.createdAt || 0),
      title: ann.title || 'New announcement',
      meta: [
        ann.priority === 'urgent'
          ? 'Urgent announcement'
          : ann.priority === 'important'
            ? 'Important announcement'
            : 'Announcement',
        ann.createdByName ? `by ${ann.createdByName}` : '',
        ann.message,
      ]
        .filter(Boolean)
        .join(' · '),
      raw: ann,
    }))

    const leaveItems = unreadLeaves.map((req) => ({
      kind: 'leave',
      id: `leave:${req.id}`,
      rawId: req.id,
      ts: Number(req.createdAt || 0),
      title: `${req.employeeName} requested ${req.leaveType || 'Leave'}`,
      meta: [
        req.leaveDate
          ? req.endDate && req.endDate !== req.leaveDate
            ? `${formatDate(req.leaveDate)} – ${formatDate(req.endDate)}`
            : formatDate(req.leaveDate)
          : '',
        req.reason,
      ]
        .filter(Boolean)
        .join(' · '),
      raw: req,
    }))

    const movementItems = unreadMovements.map((entry) => ({
      kind: 'movement',
      id: `movement:${entry.id}`,
      rawId: entry.id,
      ts: Number(entry.createdAt || 0),
      title: `${entry.employeeName || 'Employee'} ${
        entry.status === 'out' ? 'went out' : 'logged a movement'
      }`,
      meta: [entry.purpose, entry.destination || entry.reason, formatTime12h(entry.outTime)]
        .filter(Boolean)
        .join(' · '),
      raw: entry,
    }))

    const taskItems = unreadTasks.map((task) => {
      const due = task.dueDate || task.date || ''
      return {
        kind: 'task',
        id: `task:${task.id}`,
        rawId: task.id,
        ts: Number(task.assignedAt || task.updatedAt || task.createdAt || 0),
        title: task.title || 'New task',
        meta: [
          task.assignedByName ? `Assigned by ${task.assignedByName}` : 'Assigned to you',
          task.projectName,
          due ? `Due ${formatDate(due)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        raw: task,
      }
    })

    return [...announcementItems, ...leaveItems, ...movementItems, ...taskItems].sort((a, b) => b.ts - a.ts)
  }, [unreadAnnouncements, unreadLeaves, unreadMovements, unreadTasks])
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const push = usePushNotifications({ onNavigate: navigate })
  const now = useNow()
  const [notifOpen, setNotifOpen] = useState(false)
  const closeNotif = () => setNotifOpen(false)

  useEffect(() => {
    if (!notifOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setNotifOpen(false)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [notifOpen])

  const editMatch = pathname.match(/^\/employees\/([^/]+)\/edit$/)
  const projectDetailMatch =
    pathname.match(/^\/projects\/([^/]+)$/) ||
    pathname.match(/^\/employee-dashboard\/projects\/([^/]+)$/)
  const isProjectDetail = Boolean(projectDetailMatch)
  const projectClientParam =
    (pathname === '/projects' || pathname === '/employee-dashboard/projects')
      ? new URLSearchParams(search).get('client')
      : ''
  const isProjectClientView = Boolean(projectClientParam)
  const isEmployeeDetail = /^\/employees\/[^/]+$/.test(pathname) || Boolean(editMatch)
  const attendanceDay = attendanceDayOf(pathname)
  const showBackBtn =
    isEmployeeDetail || isProjectDetail || isProjectClientView || Boolean(attendanceDay)
  const detailProject = projectDetailMatch
    ? projects.find((p) => p.id === projectDetailMatch[1])
    : null
  const detailProjectClientParam = detailProject
    ? String(detailProject.client || '').trim() || '__internal__'
    : ''
  const projectsRoot = isEmployeeRole ? '/employee-dashboard/projects' : '/projects'
  const backTo = attendanceDay
    ? attendanceCalendarLink(attendanceDay, search)
    : isProjectDetail
      ? detailProjectClientParam
        ? `${projectsRoot}?client=${encodeURIComponent(detailProjectClientParam)}`
        : projectsRoot
      : isProjectClientView
        ? projectsRoot
        : editMatch
          ? `/employees/${editMatch[1]}`
          : isEmployeeRole
            ? '/employee-dashboard'
            : '/employees'
  const backLabel = attendanceDay
    ? 'Back to attendance'
    : isProjectDetail
      ? 'Back to client projects'
      : isProjectClientView
        ? 'Back to all clients'
        : editMatch
          ? 'Back to profile'
          : isEmployeeRole
            ? 'Back to dashboard'
            : 'Back to employees'

  const breadcrumbs = useMemo(
    () => resolveBreadcrumbs(pathname, search, isEmployeeRole, employees, projects),
    [pathname, search, isEmployeeRole, employees, projects],
  )

  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const time = now
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()

  return (
    <header className={styles.topbar}>
      {showMenuBtn && (
        <IconButton icon={Menu} label="Open menu" className={styles.menuBtn} onClick={onOpenMenu} />
      )}
      {showBackBtn && (
        <Link to={backTo} className={styles.backBtn} aria-label={backLabel} title={backLabel}>
          <ArrowLeft size={18} />
        </Link>
      )}

      <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1
          return (
            <Fragment key={`${crumb.label}-${idx}`}>
              {idx > 0 && <ChevronRight size={14} className={styles.crumbSep} aria-hidden="true" />}
              {crumb.to && !isLast ? (
                <Link to={crumb.to} className={styles.crumbLink}>
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className={isLast ? styles.crumbCurrent : styles.crumbParent}
                  aria-current={isLast ? 'page' : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </Fragment>
          )
        })}
      </nav>

      <div ref={filtersRef} className={styles.filters} />
      <div ref={actionsRef} className={styles.actions} />

      <div ref={searchRef} className={styles.pageSearch} />

      <span className={styles.pill}>
        <CalendarDays size={15} />
        {date}
      </span>
      <span className={`${styles.pill} ${styles.time}`}>{time}</span>
      <div className={styles.notifWrap}>
        <button
          type="button"
          className={styles.bellBtn}
          aria-label="Notifications"
          aria-expanded={notifOpen}
          onClick={() => setNotifOpen((v) => !v)}
        >
          <Bell size={18} strokeWidth={2} />
          {totalUnreadCount > 0 && (
            <span className={styles.bellBadge}>
              {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
            </span>
          )}
        </button>

        {notifOpen &&
          createPortal(
            <>
              <div className={styles.notifBackdrop} onClick={closeNotif} aria-hidden="true" />
              <div
                className={styles.notifPanel}
                role="dialog"
                aria-modal="true"
                aria-label="Notifications"
              >
                <div className={styles.notifHead}>
                  <span className={styles.notifTitle}>Notifications</span>
                  {totalUnreadCount > 0 && (
                    <button
                      type="button"
                      className={styles.notifClear}
                      onClick={() => {
                        markAllSeen()
                        markAllLeavesSeen()
                        markMovementsSeen(unreadMovements.map((entry) => entry.id))
                        onMarkAllAnnouncementsSeen?.()
                        setNotifOpen(false)
                      }}
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.notifClose}
                    onClick={closeNotif}
                    aria-label="Close notifications"
                  >
                    <X size={18} />
                  </button>
                </div>

                {totalUnreadCount === 0 ? (
                  <div className={styles.notifEmptyWrap}>
                    <p className={styles.notifEmpty}>You’re all caught up.</p>
                    {push.supported &&
                      !push.needsIosInstall &&
                      push.permission !== 'denied' &&
                      push.vapidConfigured &&
                      !push.enabled && (
                        <div className={styles.pushCenterBox}>
                          <p className={styles.pushCenterTitle}>Push notifications</p>
                          <p className={styles.pushCenterSub}>
                            Get instant alerts on this device even when the app is closed.
                          </p>
                          <button
                            type="button"
                            className={styles.pushBtn}
                            disabled={push.busy || push.testing}
                            onClick={() => push.enable()}
                          >
                            {push.busy ? 'Saving…' : 'Enable'}
                          </button>
                          {push.error && <p className={styles.pushError}>{push.error}</p>}
                        </div>
                      )}
                  </div>
                ) : (
                  <ul className={styles.notifList}>
                    {notifications.slice(0, 50).map((item) => (
                      <li key={item.id} className={styles.notifRow}>
                        <button
                          type="button"
                          className={styles.notifItem}
                          onClick={() => {
                            setNotifOpen(false)
                            if (item.kind === 'announcement') {
                              onOpenAnnouncement?.(item.raw)
                              return
                            }
                            if (item.kind === 'leave') {
                              markLeaveSeen(item.rawId)
                              navigate('/leaves')
                              return
                            }
                            if (item.kind === 'movement') {
                              markMovementsSeen([item.rawId])
                              navigate(`/movement?entry=${item.rawId}`)
                              return
                            }
                            markTaskSeen(item.rawId)
                            if (isEmployeeRole) {
                              navigate('/employee-dashboard/tasks/list')
                            } else if (item.raw.projectId) {
                              navigate(`/projects/${item.raw.projectId}`)
                            } else {
                              navigate('/tasks')
                            }
                          }}
                        >
                          <span
                            className={`${styles.notifDot} ${
                              item.kind === 'leave' || item.kind === 'movement'
                                ? styles.notifDotLeave
                                : item.kind === 'announcement'
                                  ? styles.notifDotAnnouncement
                                  : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span className={styles.notifText}>
                            <strong>{item.title}</strong>
                            {item.meta && <small>{item.meta}</small>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {push.supported &&
                  !(
                    totalUnreadCount === 0 &&
                    !push.needsIosInstall &&
                    push.permission !== 'denied' &&
                    push.vapidConfigured &&
                    !push.enabled
                  ) && (
                    <div className={styles.pushFooter}>
                      {push.needsIosInstall ? (
                        <p className={styles.pushHint}>
                          On iPhone/iPad, tap Share → Add to Home Screen to enable push alerts.
                        </p>
                      ) : push.permission === 'denied' ? (
                        <p className={styles.pushHint}>
                          Push alerts are blocked in your browser settings.
                        </p>
                      ) : !push.vapidConfigured ? (
                        !isEmployeeRole ? (
                          <p className={styles.pushHint}>
                            Add VITE_FIREBASE_VAPID_KEY to enable push alerts.
                          </p>
                        ) : null
                      ) : push.enabled ? (
                        <div className={styles.pushRow}>
                          <span className={styles.pushLabel}>
                            <span className={styles.pushDotOn} aria-hidden="true" />
                            Push alerts on
                          </span>
                          <div className={styles.pushBtns}>
                            {!isEmployeeRole && (
                              <button
                                type="button"
                                className={`${styles.pushBtn} ${styles.pushBtnOff}`}
                                disabled={push.busy || push.testing}
                                onClick={() => push.sendTest()}
                              >
                                {push.testing ? 'Sending…' : 'Test'}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${styles.pushBtn} ${styles.pushBtnOff}`}
                              disabled={push.busy || push.testing}
                              onClick={() => push.disable()}
                            >
                              {push.busy ? 'Saving…' : 'Turn off'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.pushRowCentered}>
                          <span className={styles.pushLabel}>Push notifications</span>
                          <button
                            type="button"
                            className={styles.pushBtn}
                            disabled={push.busy || push.testing}
                            onClick={() => push.enable()}
                          >
                            {push.busy ? 'Saving…' : 'Enable'}
                          </button>
                        </div>
                      )}
                      {push.statusMessage && <p className={styles.pushHint}>{push.statusMessage}</p>}
                      {push.error && <p className={styles.pushError}>{push.error}</p>}
                    </div>
                  )}
              </div>
            </>,
            document.body,
          )}
      </div>
    </header>
  )
}

export default Topbar
