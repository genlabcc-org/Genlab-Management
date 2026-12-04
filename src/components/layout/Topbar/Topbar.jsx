import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, Bell, CalendarDays, Menu } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import Avatar from '../../common/Avatar/Avatar.jsx'
import ExpandableSearch from '../../common/ExpandableSearch/ExpandableSearch.jsx'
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

function Topbar({ onOpenMenu, showMenuBtn = true, actionsRef, filtersRef, searchRef }) {
  const { user, isEmployeeRole } = useAuth()
  const { pathname } = useLocation()
  const now = useNow()

  const editMatch = pathname.match(/^\/employees\/([^/]+)\/edit$/)
  const isEmployeeDetail = /^\/employees\/[^/]+$/.test(pathname) || Boolean(editMatch)
  const backTo = editMatch
    ? `/employees/${editMatch[1]}`
    : isEmployeeRole
      ? '/employee-dashboard'
      : '/employees'
  const backLabel = editMatch
    ? 'Back to profile'
    : isEmployeeRole
      ? 'Back to dashboard'
      : 'Back to employees'

  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const time = now
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()

  return (
    <header className={styles.topbar}>
      {showMenuBtn && (
        <IconButton icon={Menu} label="Open menu" className={styles.menuBtn} onClick={onOpenMenu} />
      )}
      {isEmployeeDetail ? (
        <Link to={backTo} className={styles.backBtn} aria-label={backLabel} title={backLabel}>
          <ArrowLeft size={18} />
        </Link>
      ) : (
        <Avatar name={user?.name} size="lg" tone="ink" src={user?.photoURL} />
      )}

      <div ref={searchRef} className={styles.pageSearch} />
      <div className={styles.globalSearch}>
        <ExpandableSearch placeholder="Search anything…" label="Search" width={240} />
      </div>

      <div ref={filtersRef} className={styles.filters} />
      <div ref={actionsRef} className={styles.actions} />

      <span className={styles.pill}>
        <CalendarDays size={15} />
        {date}
      </span>
      <span className={`${styles.pill} ${styles.time}`}>{time}</span>
      <IconButton icon={Bell} label="Notifications" />
    </header>
  )
}

export default Topbar
