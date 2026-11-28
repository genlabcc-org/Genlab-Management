import { AlarmClock, PartyPopper } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { dueLabel } from '../../../utils/date.js'
import QuickActions from '../QuickActions/QuickActions.jsx'
import styles from './WelcomeBanner.module.css'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/** `tasks` arrive sorted: open tasks first, soonest due date first. */
function WelcomeBanner({ tasks = [], onAction }) {
  const { user } = useAuth()
  const firstName = user?.name?.split(' ')[0] || 'there'
  const nextTask = tasks.find((task) => !task.done)
  const openCount = tasks.filter((task) => !task.done).length

  return (
    <section className={styles.banner}>
      <div className={styles.intro}>
        <h1 className={styles.title}>
          {greeting()}, {firstName}.
        </h1>
        <p className={styles.subtitle}>
          {openCount
            ? `You have ${openCount} open task${openCount === 1 ? '' : 's'} on your list.`
            : 'Your projects, people and deadlines are ready to be organized.'}
        </p>
      </div>

      <div className={styles.bottom}>
        {nextTask ? (
          <p className={styles.reminder}>
            <AlarmClock size={16} />
            Next up: <span className={styles.reminderLink}>{nextTask.title}</span> ·{' '}
            {dueLabel(nextTask.dueDate).label}
          </p>
        ) : (
          <p className={styles.reminder}>
            <PartyPopper size={16} />
            You&apos;re all caught up.
          </p>
        )}
        <QuickActions onAction={onAction} />
      </div>
    </section>
  )
}

export default WelcomeBanner
