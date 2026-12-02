import { useMemo, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  FolderKanban,
  Home,
  LogOut,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import { NAV_FOOTER, NAV_ITEMS } from '../../../constants/navigation.js'
import Button from '../../common/Button/Button.jsx'
import Logo from '../../common/Logo/Logo.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from './Sidebar.module.css'

const itemClass = ({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`
const subItemClass = ({ isActive }) => `${styles.subItem} ${isActive ? styles.subActive : ''}`

function Sidebar({ collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const { user, logout } = useAuth()
  const { employees } = useEmployees()
  const { pathname } = useLocation()
  const [openGroups, setOpenGroups] = useState({ projects: true })
  const [confirmLogout, setConfirmLogout] = useState(false)
  let employeeLogin = false
  try {
    employeeLogin = localStorage.getItem('genlab.auth.role') === 'employee'
  } catch {
    // Keep the full navigation visible when browser storage is unavailable.
  }

  const profilePath = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    const me = email ? employees.find((e) => String(e.email || '').toLowerCase() === email) : null
    return me ? `/employees/${me.id}` : '/employees'
  }, [user?.email, employees])

  const navItems = employeeLogin
    ? [
        { id: 'home', label: 'Home', icon: Home, path: '/employee-dashboard' },
        {
          id: 'attendance',
          label: 'Attendance',
          icon: CalendarCheck,
          path: '/employee-dashboard/attendance',
        },
        { id: 'projects', label: 'Projects', icon: FolderKanban, path: '/projects' },
        { id: 'profile', label: 'Profile', icon: User, path: profilePath },
      ]
    : NAV_ITEMS
  const footerItems = employeeLogin ? [] : NAV_FOOTER

  const groupHasActive = (item) => item.children?.some((child) => child.path === pathname)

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
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${
          mobileOpen ? styles.mobileOpen : ''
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
                      end={item.path === '/'}
                      className={itemClass}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                    >
                      <Icon size={18} strokeWidth={2} className={styles.icon} />
                      <span className={styles.label}>{item.label}</span>
                      {item.badge && <span className={styles.count}>{item.badge}</span>}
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
                    <ChevronDown
                      size={16}
                      className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <ul className={styles.subList}>
                      {item.children.map((child) => (
                        <li key={child.id}>
                          <NavLink to={child.path} end className={subItemClass} onClick={onCloseMobile}>
                            {child.label}
                            {child.tag && <span className={styles.tag}>{child.tag}</span>}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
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

      <Modal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Log out"
        subtitle="Are you sure you want to log out of GenLab Management?"
        width={420}
        footer={
          <>
            <Button variant="soft" onClick={() => setConfirmLogout(false)}>
              Cancel
            </Button>
            <Button variant="danger" icon={LogOut} onClick={logout}>
              Log out
            </Button>
          </>
        }
      />
    </>
  )
}

export default Sidebar
