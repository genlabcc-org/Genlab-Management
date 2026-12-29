import { useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployeeAnnouncements } from '../../hooks/useEmployeeAnnouncements.js'
import AnnouncementModal from '../../components/common/AnnouncementModal/AnnouncementModal.jsx'
import FloatingBot from '../../components/common/FloatingBot/FloatingBot.jsx'
import MobileBottomNav from '../../components/layout/MobileBottomNav/MobileBottomNav.jsx'
import Sidebar from '../../components/layout/Sidebar/Sidebar.jsx'
import Topbar from '../../components/layout/Topbar/Topbar.jsx'
import { TopbarSlotContext } from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './DashboardLayout.module.css'

const SHOW_FLOATING_BOT = false

function DashboardLayout() {
  const { isEmployeeRole } = useAuth()
  const {
    announcements,
    unreadAnnouncements,
    unreadAnnouncementCount,
    popupQueue,
    markAnnouncementSeen,
    dismissAnnouncementPopup,
    markAllAnnouncementsSeen,
  } = useEmployeeAnnouncements()
  const [pickedAnnouncement, setPickedAnnouncement] = useState(null)
  // A push alert opens the employee dashboard with ?announcement=…
  const [linkedId, setLinkedId] = useOpenedId('announcement')
  const linkedAnnouncement =
    (isEmployeeRole && linkedId && announcements.find((ann) => ann.id === linkedId)) || null
  const manualAnnouncement = pickedAnnouncement || linkedAnnouncement
  const activeAutoPopup =
    isEmployeeRole && !manualAnnouncement && popupQueue.length > 0 ? popupQueue[0] : null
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
          unreadAnnouncements={unreadAnnouncements}
          unreadAnnouncementCount={unreadAnnouncementCount}
          onOpenAnnouncement={(ann) => {
            setPickedAnnouncement(ann)
            markAnnouncementSeen(ann)
          }}
          onMarkAllAnnouncementsSeen={markAllAnnouncementsSeen}
        />
        <div className={styles.content}>
          <TopbarSlotContext.Provider value={topbarSlots}>
            <Outlet />
          </TopbarSlotContext.Provider>
        </div>
      </div>
      {isEmployeeRole && <MobileBottomNav />}
      {SHOW_FLOATING_BOT && isEmployeeRole && <FloatingBot raised />}
      {manualAnnouncement ? (
        <AnnouncementModal
          announcement={manualAnnouncement}
          onClose={() => {
            if (pickedAnnouncement) {
              setPickedAnnouncement(null)
              return
            }
            markAnnouncementSeen(linkedAnnouncement)
            setLinkedId('')
          }}
        />
      ) : activeAutoPopup ? (
        <AnnouncementModal
          announcement={activeAutoPopup}
          queueCount={popupQueue.length}
          onAcknowledge={() => markAnnouncementSeen(activeAutoPopup)}
          onDismiss={() => dismissAnnouncementPopup(activeAutoPopup)}
        />
      ) : null}
    </div>
  )
}

export default DashboardLayout
