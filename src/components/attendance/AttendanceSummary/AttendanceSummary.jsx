import { ATTENDANCE_STATUSES } from '../../../constants/attendance.js'
import styles from './AttendanceSummary.module.css'

function AttendanceSummary({ counts, total, holiday }) {
  const unmarked = total - Object.values(counts).reduce((a, b) => a + b, 0)

  return (
    <section className={styles.wrap} aria-label="Attendance summary">
      <div className={styles.grid}>
        {ATTENDANCE_STATUSES.map((status) => (
          <article key={status.id} className={styles.card}>
            <span className={`${styles.dot} ${styles[status.tone]}`} />
            <p className={styles.value}>{counts[status.id] || 0}</p>
            <p className={styles.label}>{status.label}</p>
          </article>
        ))}
        <article className={styles.card} title={holiday?.name}>
          <span className={`${styles.dot} ${holiday ? styles.primary : styles.neutral}`} />
          <p className={styles.value}>{unmarked}</p>
          <p className={styles.label}>{holiday ? 'Holiday' : 'Not marked'}</p>
        </article>
      </div>
    </section>
  )
}

export default AttendanceSummary
