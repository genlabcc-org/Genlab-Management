import { useEffect, useState } from 'react'
import { Bell, CalendarDays, Menu, Search } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import Avatar from '../../common/Avatar/Avatar.jsx'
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

function Topbar({ onOpenMenu, showMenuBtn = true }) {
  const { user } = useAuth()
  const now = useNow()

  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const time = now
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()

  return (
    <header className={styles.topbar}>
      {showMenuBtn && (
        <IconButton icon={Menu} label="Open menu" className={styles.menuBtn} onClick={onOpenMenu} />
      )}
      <Avatar name={user?.name} size="lg" tone="ink" src={user?.photoURL} />

      <label className={styles.search}>
        <Search size={17} className={styles.searchIcon} />
        <input
          type="search"
          placeholder="Search projects, team members, clients or tasks"
          className={styles.searchInput}
        />
      </label>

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
