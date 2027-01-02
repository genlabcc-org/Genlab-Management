import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  Clock,
  FolderKanban,
  Home,
  LogOut,
  Receipt,
  ShieldCheck,
  User,
  X,
} from 'lucide-react'
import { useFinance } from '../../../context/FinanceContext.jsx'
import { modules } from '../../../pages/Finance/model.js'
import { useAuth } from '../../../context/AuthContext.jsx'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import { useUsers } from '../../../hooks/useCollections.js'
import { useEmployeeTaskNotifications } from '../../../hooks/useEmployeeTaskNotifications.js'
import { useAdminLeaveNotifications } from '../../../hooks/useAdminLeaveNotifications.js'
import { NAV_FOOTER, NAV_ITEMS } from '../../../constants/navigation.js'
import { normalizePermissions } from '../../../constants/permissions.js'
import ManualCheckButton from '../../attendance/ManualCheckButton/ManualCheckButton.jsx'
import Avatar from '../../common/Avatar/Avatar.jsx'
import ConfirmDialog from '../../common/ConfirmDialog/ConfirmDialog.jsx'
import Logo from '../../common/Logo/Logo.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './Sidebar.module.css'

const itemClass = ({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`
const subItemClass = ({ isActive }) => `${styles.subItem} ${isActive ? styles.subActive : ''}`

const financeLinks = new Map(Object.entries(modules).map(([kind, page]) => [page[2], kind]))
financeLinks.set('reimbursement', 'claim')

// Give a deliberate hover or keyboard focus a head start, without fetching
// every register when the sidebar opens.
function useFinanceLinks() {
  const { cache } = useFinance()
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [cache])
  return (id) => {
    const kind = financeLinks.get(id)
    if (!kind) return undefined
    const cancel = () => clearTimeout(timer.current)
    const start = () => {
      cancel()
      timer.current = setTimeout(() => {
        // The page handles errors and retries when the link is opened.
        cache.load(kind).catch(() => {})
      }, 120)
    }
    return { onPointerEnter: start, onPointerLeave: cancel, onFocus: start, onBlur: cancel }
  }
}

function Sidebar({ collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const {
    user,
    logout,
    isEmployeeRole,
    canAccessAdmin,
    canAccessEmployee,
    switchPortal,
  } = useAuth()
  const { employees } = useEmployees()
  const { users } = useUsers()
  const { unreadCount: unreadTasksCount } = useEmployeeTaskNotifications()
  const { pendingCount: pendingLeavesCount } = useAdminLeaveNotifications()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [openGroups, setOpenGroups] = useState({})
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [switchingPortal, setSwitchingPortal] = useState(false)
  const employeeLogin = isEmployeeRole
  const financeLink = useFinanceLinks()

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    return email ? employees.find((e) => String(e.email || '').toLowerCase() === email) : null
  }, [user?.email, employees])

  const userDoc = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    return (
      users.find((u) => u.id === user?.id) ||
      (email ? users.find((u) => String(u.email || '').trim().toLowerCase() === email) : null)
    )
  }, [users, user?.id, user?.email])

  const hasEmployeeDashboard = Boolean(canAccessEmployee || me)
  const hasAdminAccess = Boolean(
    userDoc ? userDoc.role === 'admin' : canAccessAdmin,
  )

  const handlePortalSwitch = async (targetPortal) => {
    if (switchingPortal) return
    setSwitchingPortal(true)
    try {
      const result = await switchPortal(targetPortal)
      if (result?.allowed) {
        onCloseMobile?.()
        navigate(result.portal === 'admin' ? '/' : '/employee-dashboard', { replace: true })
      }
    } finally {
      setSwitchingPortal(false)
    }
  }

  const myPermissions = useMemo(() => {
    if (Array.isArray(userDoc?.permissions)) {
      return normalizePermissions(userDoc.permissions, userDoc.permissionsVersion)
    }
    return null
  }, [userDoc])

  const adminNavItems = useMemo(() => {
    const base = !Array.isArray(myPermissions)
      ? NAV_ITEMS
      : NAV_ITEMS.map((group) =>
        group.children
          ? {
              ...group,
              children: group.children.filter((child) => myPermissions.includes(child.permissionId ?? child.id)),
            }
          : group,
      ).filter((group) => !group.children || group.children.length > 0)

    if (unreadTasksCount <= 0 && pendingLeavesCount <= 0) return base

    return base.map((group) => {
      if (group.id === 'projects-work' && unreadTasksCount > 0) {
        return {
          ...group,
          badge: unreadTasksCount,
          children: group.children?.map((child) =>
            child.id === 'work-tasks' ? { ...child, badge: unreadTasksCount } : child,
          ),
        }
      }
      if (group.id === 'people' && pendingLeavesCount > 0) {
        return {
          ...group,
          badge: pendingLeavesCount,
          children: group.children?.map((child) =>
            child.id === 'people-leaves' ? { ...child, badge: pendingLeavesCount } : child,
          ),
        }
      }
      return group
    })
  }, [myPermissions, unreadTasksCount, pendingLeavesCount])

  const profilePath = me ? `/employees/${me.id}` : '/employees'
  const adminProfilePath = me ? `/employees/${me.id}` : '/my-profile'

  const navItems = employeeLogin
    ? [
        { id: 'home', label: 'Home', icon: Home, path: '/employee-dashboard' },
        {
          id: 'attendance',
          label: 'Attendance',
          icon: CalendarCheck,
          path: '/employee-dashboard/attendance',
        },
        {
          id: 'movement',
          label: 'Movement',
          icon: ArrowLeftRight,
          path: '/employee-dashboard/movement',
        },
        {
          id: 'leaves',
          label: 'Leaves',
          icon: CalendarDays,
          path: '/employee-dashboard/leaves',
        },
        {
          id: 'emp-projects-work',
          label: 'Projects',
          icon: FolderKanban,
          badge: unreadTasksCount > 0 ? unreadTasksCount : undefined,
          children: [
            {
              id: 'emp-projects',
              label: 'Projects',
              path: '/employee-dashboard/projects',
            },
            {
              id: 'emp-tasks-list',
              label: 'Tasks List',
              path: '/employee-dashboard/tasks/list',
              badge: unreadTasksCount > 0 ? unreadTasksCount : undefined,
            },
            { id: 'emp-tasks-calendar', label: 'Calendar View', path: '/employee-dashboard/tasks' },
            { id: 'emp-tasks-report', label: 'Task Report', path: '/employee-dashboard/tasks/report' },
          ],
        },
        {
          id: 'reimbursement',
          label: 'Reimbursements',
          icon: Receipt,
          path: '/employee-dashboard/reimbursement',
        },
        { id: 'profile', label: 'Profile', icon: User, path: profilePath },
      ]
    : adminNavItems
  const footerItems = employeeLogin ? [] : NAV_FOOTER

  const resolveChildPath = (child) =>
    child.id === 'home-my-profile' ? adminProfilePath : child.path

  const groupHasActive = (item) =>
    item.children?.some((child) => {
      const target = resolveChildPath(child)
      return (
        target === pathname ||
        (target === '/employees' && pathname.startsWith('/employees/')) ||
        (target === '/attendance' && pathname.startsWith('/attendance/')) ||
        (target === '/projects' && pathname.startsWith('/projects/')) ||
        (target === '/employee-dashboard/projects' &&
          pathname.startsWith('/employee-dashboard/projects/'))
      )
    })

  const handleGroup = (item) => {
    if (collapsed) {
      onToggle()
      setOpenGroups((prev) => ({ ...prev, [item.id]: true }))
    } else {
      setOpenGroups((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
    }
  }

  return (
    <>
      <div
        className={`${styles.backdrop} ${mobileOpen ? styles.backdropOpen : ''}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.mobileOpen : ''
          }`}
      >
        <div className={styles.top}>
          <Logo showText={!collapsed} stacked />
          <IconButton
            icon={ChevronLeft}
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={styles.collapseBtn}
            onClick={onToggle}
          />
          <IconButton icon={X} label="Close menu" className={styles.closeBtn} onClick={onCloseMobile} />
        </div>

        <nav className={styles.nav}>
          <ul className={styles.list}>
            {navItems.map((item) => {
              const Icon = item.icon

              if (!item.children) {
                return (
                  <li key={item.id}>
                    <NavLink
                      to={item.path}
                      {...financeLink(item.id)}
                      end={item.path === '/' || item.path === '/employee-dashboard'}
                      className={itemClass}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                    >
                      <Icon size={18} strokeWidth={2} className={styles.icon} />
                      <span className={styles.label}>{item.label}</span>
                      {item.badge > 0 && (
                        <span className={styles.count}>{item.badge > 99 ? '99+' : item.badge}</span>
                      )}
                    </NavLink>
                  </li>
                )
              }

              const isOpen = (openGroups[item.id] || groupHasActive(item)) && !collapsed
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`${styles.item} ${collapsed && groupHasActive(item) ? styles.active : ''}`}
                    onClick={() => handleGroup(item)}
                    title={collapsed ? item.label : undefined}
                    aria-expanded={isOpen}
                  >
                    <Icon size={18} strokeWidth={2} className={styles.icon} />
                    <span className={styles.label}>{item.label}</span>
                    {item.badge > 0 && (
                      <span className={styles.count}>{item.badge > 99 ? '99+' : item.badge}</span>
                    )}
                    <ChevronDown
                      size={16}
                      className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <ul className={styles.subList}>
                      {item.children.map((child) => (
                        <li key={child.id}>
                          <NavLink
                            to={resolveChildPath(child)}
                            {...financeLink(child.id)}
                            end={child.id !== 'emp-projects' && child.id !== 'work-projects'}
                            className={subItemClass}
                            onClick={onCloseMobile}
                          >
                            <span className={styles.subLabel}>{child.label}</span>
                            {child.badge > 0 && (
                              <span className={styles.subCount}>
                                {child.badge > 99 ? '99+' : child.badge}
                              </span>
                            )}
                            {child.tag && <span className={styles.tag}>{child.tag}</span>}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
            {employeeLogin && me && (
              <li>
                <ManualCheckButton employeeId={me.id} className={styles.item} title={collapsed}>
                  {(label) => (
                    <>
                      <Clock size={18} strokeWidth={2} className={styles.icon} />
                      <span className={styles.label}>{label}</span>
                    </>
                  )}
                </ManualCheckButton>
              </li>
            )}
          </ul>
        </nav>

        <ul className={styles.footer}>
          {footerItems.map(({ id, label, icon: Icon, path }) => (
            <li key={id}>
              <NavLink
                to={path}
                className={itemClass}
                onClick={onCloseMobile}
                title={collapsed ? label : undefined}
              >
                <Icon size={18} className={styles.icon} />
                <span className={styles.label}>{label}</span>
              </NavLink>
            </li>
          ))}
          {!employeeLogin && hasEmployeeDashboard && (
            <li>
              <button
                type="button"
                className={`${styles.item} ${styles.portalSwitch}`}
                onClick={() => handlePortalSwitch('employee')}
                disabled={switchingPortal}
                title={collapsed ? 'Go to Employee Dashboard' : undefined}
              >
                <ArrowLeftRight size={14} strokeWidth={1.8} className={styles.icon} />
                <span className={styles.label}>
                  {switchingPortal ? 'Switching…' : 'Go to Employee Dashboard'}
                </span>
              </button>
            </li>
          )}
          {employeeLogin && hasAdminAccess && (
            <li>
              <button
                type="button"
                className={`${styles.item} ${styles.portalSwitch}`}
                onClick={() => handlePortalSwitch('admin')}
                disabled={switchingPortal}
                title={collapsed ? 'Go to Admin Panel' : undefined}
              >
                <ShieldCheck size={14} strokeWidth={1.8} className={styles.icon} />
                <span className={styles.label}>
                  {switchingPortal ? 'Switching…' : 'Go to Admin Panel'}
                </span>
              </button>
            </li>
          )}
          <li className={styles.profileRow}>
            <NavLink
              to={employeeLogin ? profilePath : adminProfilePath}
              className={styles.profileLink}
              onClick={onCloseMobile}
              title={collapsed ? me?.name || user?.name || 'Profile' : undefined}
            >
              <Avatar
                name={me?.name || user?.name}
                size="sm"
                tone="ink"
                src={me?.photoURL || user?.photoURL}
                viewable={false}
              />
              <span className={styles.profileInfo}>
                <span className={styles.profileName}>{me?.name || user?.name || 'Profile'}</span>
                <span className={styles.profileMeta}>{user?.email || (employeeLogin ? 'Employee' : 'Admin')}</span>
              </span>
            </NavLink>
          </li>
          <li>
            <button
              type="button"
              className={`${styles.item} ${styles.logout}`}
              onClick={() => setConfirmLogout(true)}
              title={collapsed ? 'Log out' : undefined}
            >
              <LogOut size={18} className={styles.icon} />
              <span className={styles.label}>Log out</span>
            </button>
          </li>
        </ul>
      </aside>

      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={logout}
        title="Log out"
        message="Are you sure you want to log out of GenLab Management?"
        confirmLabel="Log out"
        variant="danger"
        icon={LogOut}
      />
    </>
  )
}

export default Sidebar
