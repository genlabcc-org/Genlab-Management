import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import MobileBottomNav from '../../components/layout/MobileBottomNav/MobileBottomNav.jsx'
import Sidebar from '../../components/layout/Sidebar/Sidebar.jsx'
import Topbar from '../../components/layout/Topbar/Topbar.jsx'
import styles from './DashboardLayout.module.css'

function readAuthRole() {
  try {
    return localStorage.getItem('genlab.auth.role') || 'employee'
  } catch {
    return 'employee'
  }
}

function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const isEmployee = readAuthRole() === 'employee'

  return (
    <div
      className={`${styles.shell} ${collapsed ? styles.collapsed : ''} ${
        isEmployee ? styles.employeeMobile : ''
      }`}
    >
      <div className={isEmployee ? styles.desktopOnlySidebar : undefined}>
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((prev) => !prev)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      </div>
      <div className={styles.main}>
        <Topbar onOpenMenu={() => setMobileOpen(true)} showMenuBtn={!isEmployee} />
        <div className={styles.content}>
          <Outlet />
        </div>
      </div>
      {isEmployee && <MobileBottomNav />}
    </div>
  )
}

export default DashboardLayout
