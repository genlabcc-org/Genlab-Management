import { useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployeeAnnouncements } from '../../hooks/useEmployeeAnnouncements.js'
import AnnouncementModal from '../../components/common/AnnouncementModal/AnnouncementModal.jsx'
import FloatingBot from '../../components/common/FloatingBot/FloatingBot.jsx'
import MobileBottomNav from '../../components/layout/MobileBottomNav/MobileBottomNav.jsx'
import Sidebar from '../../components/layout/Sidebar/Sidebar.jsx'
import Topbar from '../../components/layout/Topbar/Topbar.jsx'
import { TopbarSlotContext } from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './DashboardLayout.module.css'

function DashboardLayout() {
  const { isEmployeeRole } = useAuth()
  const { popupQueue, markAnnouncementSeen, dismissAnnouncementPopup } = useEmployeeAnnouncements()
  const activePopup = isEmployeeRole && popupQueue.length > 0 ? popupQueue[0] : null
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [actionsSlot, setActionsSlot] = useState(null)
  const [filtersSlot, setFiltersSlot] = useState(null)
  const [searchSlot, setSearchSlot] = useState(null)
  const topbarSlots = useMemo(
    () => ({ actions: actionsSlot, filters: filtersSlot, search: searchSlot }),
    [actionsSlot, filtersSlot, searchSlot],
  )

  return (
    <div
      className={`${styles.shell} ${collapsed ? styles.collapsed : ''} ${
        isEmployeeRole ? styles.employeeMobile : ''
      }`}
    >
      <div className={isEmployeeRole ? styles.desktopOnlySidebar : undefined}>
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((prev) => !prev)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      </div>
      <div className={styles.main}>
        <Topbar
          onOpenMenu={() => setMobileOpen(true)}
          showMenuBtn={!isEmployeeRole}
          actionsRef={setActionsSlot}
          filtersRef={setFiltersSlot}
          searchRef={setSearchSlot}
        />
        <div className={styles.content}>
          <TopbarSlotContext.Provider value={topbarSlots}>
            <Outlet />
          </TopbarSlotContext.Provider>
        </div>
      </div>
      {isEmployeeRole && <MobileBottomNav />}
      {isEmployeeRole && <FloatingBot raised />}
      {activePopup && (
        <AnnouncementModal
          announcement={activePopup}
          queueCount={popupQueue.length}
          onAcknowledge={() => markAnnouncementSeen(activePopup)}
          onDismiss={() => dismissAnnouncementPopup(activePopup)}
        />
      )}
    </div>
  )
}

export default DashboardLayout
