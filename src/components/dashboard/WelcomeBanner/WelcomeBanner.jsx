import { AlarmClock } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { REMINDER } from '../../../data/dashboardData.js'
import QuickActions from '../QuickActions/QuickActions.jsx'
import styles from './WelcomeBanner.module.css'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function WelcomeBanner() {
  const { user } = useAuth()
  const firstName = user?.name?.split(' ')[0] || 'there'

  return (
    <section className={styles.banner}>
      <div className={styles.intro}>
        <h1 className={styles.title}>
          {greeting()}, {firstName}. Today’s a shipping day.
        </h1>
        <p className={styles.subtitle}>Your projects, people and deadlines are ready to be organized.</p>
      </div>

      <div className={styles.bottom}>
        <p className={styles.reminder}>
          <AlarmClock size={16} />
          Quick remind: {REMINDER.time} {REMINDER.text}{' '}
          <a href="#reminder" className={styles.reminderLink}>
            {REMINDER.person}
          </a>
        </p>
        <QuickActions />
      </div>
    </section>
  )
}

export default WelcomeBanner
