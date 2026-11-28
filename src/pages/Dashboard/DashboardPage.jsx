import WelcomeBanner from '../../components/dashboard/WelcomeBanner/WelcomeBanner.jsx'
import StatsOverview from '../../components/dashboard/StatsOverview/StatsOverview.jsx'
import RecentActivity from '../../components/dashboard/RecentActivity/RecentActivity.jsx'
import MyTasks from '../../components/dashboard/MyTasks/MyTasks.jsx'
import styles from './DashboardPage.module.css'

function DashboardPage() {
  return (
    <div className={styles.page}>
      <WelcomeBanner />
      <StatsOverview />
      <RecentActivity />
      <MyTasks />
    </div>
  )
}

export default DashboardPage
