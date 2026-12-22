import { useMemo } from 'react'
import { NavLink } from 'react-router-dom'
import { CalendarCheck, CheckSquare, FolderKanban, Home, User } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import { useEmployeeTaskNotifications } from '../../../hooks/useEmployeeTaskNotifications.js'
import styles from './MobileBottomNav.module.css'

const navClass = ({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`

function MobileBottomNav() {
  const { user } = useAuth()
  const { employees } = useEmployees()
  const { unreadCount } = useEmployeeTaskNotifications()

  const profilePath = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    const me = email ? employees.find((e) => String(e.email || '').toLowerCase() === email) : null
    return me ? `/employees/${me.id}` : '/employees'
  }, [user?.email, employees])

  const items = [
    { id: 'home', label: 'Home', icon: Home, path: '/employee-dashboard', end: true },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck, path: '/employee-dashboard/attendance', end: false },
    { id: 'projects', label: 'Projects', icon: FolderKanban, path: '/employee-dashboard/projects', end: false },
    {
      id: 'tasks',
      label: 'Tasks',
      icon: CheckSquare,
      path: '/employee-dashboard/tasks/list',
      end: false,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { id: 'profile', label: 'Profile', icon: User, path: profilePath, end: false },
  ]

  return (
    <nav className={styles.nav} aria-label="Mobile navigation">
      {items.map(({ id, label, icon: Icon, path, end, badge }) => (
        <NavLink key={id} to={path} end={end} className={navClass}>
          <span className={styles.iconWrap}>
            <Icon size={19} strokeWidth={2.1} />
            {badge && <span className={styles.badge}>{badge > 99 ? '99+' : badge}</span>}
          </span>
          <span className={styles.label}>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export default MobileBottomNav
