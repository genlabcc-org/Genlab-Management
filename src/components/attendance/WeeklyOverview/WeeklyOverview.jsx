import { formatDate } from '../../../utils/date.js'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import styles from './WeeklyOverview.module.css'

/**
 * days: [{ date, rate, attended, total }]
 */
function WeeklyOverview({ days, selectedDate, onSelect }) {
  return (
    <section className={styles.card}>
      <SectionHeader title="Last 7 working days" />
      <div className={styles.bars}>
        {days.map((day) => {
          const selected = day.date === selectedDate
          return (
            <button
              key={day.date}
              type="button"
              className={`${styles.day} ${selected ? styles.selected : ''}`}
              onClick={() => onSelect(day.date)}
              title={`${day.attended} of ${day.total} attended`}
            >
              <span className={styles.rate}>{day.rate}%</span>
              <span className={styles.track}>
                <span className={styles.fill} style={{ height: `${Math.max(day.rate, 4)}%` }} />
              </span>
              <span className={styles.weekday}>{formatDate(day.date, { weekday: 'short' })}</span>
              <span className={styles.date}>{formatDate(day.date, { day: 'numeric', month: 'short' })}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export default WeeklyOverview
