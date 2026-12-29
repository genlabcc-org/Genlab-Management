import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { DAY_GROUPS, PRESENT_GROUP, groupDay } from '../../../utils/attendanceDay.js'
import { isSundayISO } from '../../../utils/attendanceStatus.js'
import { formatDate, toISODate } from '../../../utils/date.js'
import styles from './AttendanceDayCounts.module.css'

const COUNTS = [PRESENT_GROUP, ...DAY_GROUPS]

/**
 * The month as a calendar for everyone: how many are present, absent, late, on leave and so on each day.
 * A day opens `dayLink(iso)`, the page with the names.
 */
function AttendanceDayCounts({
  employees,
  recordByEmpDate,
  leaveByEmpDate,
  month,
  dayLink,
}) {
  const today = toISODate()

  const days = useMemo(() => {
    const [year, monthNumber] = month.split('-').map(Number)
    const count = new Date(year, monthNumber, 0).getDate()
    return Array.from({ length: count }, (_, i) => {
      const iso = `${month}-${String(i + 1).padStart(2, '0')}`
      const people = groupDay(employees, iso, {
        recordByEmpDate,
        leaveByEmpDate,
        today,
      })
      return { iso, day: i + 1, isSunday: isSundayISO(iso), people }
    })
  }, [employees, recordByEmpDate, leaveByEmpDate, month, today])

  const blanks = new Date(`${month}-01T00:00:00`).getDay()

  return (
    <section className={styles.card} aria-label="Attendance calendar">
      <div className={styles.legend}>
        {COUNTS.map((g) => (
          <span key={g.id} className={styles.legendItem}>
            <span className={`${styles.legendCode} ${styles[g.tone]}`}>{g.short}</span>
            {g.label}
          </span>
        ))}
      </div>

      <div className={styles.grid}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <span key={d} className={styles.weekday}>
            {d}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {days.map(({ iso, day, isSunday, people }) => {
          const shown = COUNTS.filter((g) => people[g.id])
          const Day = shown.length ? Link : 'div'
          return (
            <Day
              key={iso}
              {...(Day === Link && { to: dayLink(iso) })}
              className={`${styles.day} ${iso === today ? styles.today : ''} ${isSunday ? styles.off : ''}`}
              aria-label={[
                formatDate(iso),
                isSunday && 'Week off',
                ...shown.map((g) => `${people[g.id].length} ${g.label}`),
              ]
                .filter(Boolean)
                .join(', ')}
            >
              <span className={styles.dayTop}>
                <span className={styles.dayNum}>{day}</span>
                {isSunday && <span className={styles.offLabel}>Week off</span>}
              </span>
              {shown.map((g) => (
                <span key={g.id} className={`${styles.count} ${styles[g.tone]}`}>
                  <span className={styles.long}>{g.label}</span>
                  <span className={styles.short}>{g.short}</span>
                  <strong>{people[g.id].length}</strong>
                </span>
              ))}
            </Day>
          )
        })}
      </div>
    </section>
  )
}

export default AttendanceDayCounts
