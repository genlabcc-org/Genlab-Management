import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ATTENDED, statusMeta } from '../../../constants/attendance.js'
import { statusTone } from '../../../constants/employees.js'
import { formatTime12h, toISODate } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import styles from './MonthlyAttendanceGrid.module.css'

const pad = (n) => String(n).padStart(2, '0')

/** Every day of a 'YYYY-MM' month as { iso, day, weekday, isSunday }. */
function daysOfMonth(month) {
  const [y, m] = month.split('-').map(Number)
  const count = new Date(y, m, 0).getDate()
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(y, m - 1, i + 1)
    return {
      iso: `${month}-${pad(i + 1)}`,
      day: i + 1,
      weekday: date.toLocaleDateString('en-GB', { weekday: 'short' }),
      isSunday: date.getDay() === 0,
    }
  })
}

/** What one day cell shows: { label, tone, title }. */
function cellFor(emp, day, rec, today) {
  const meta = statusMeta(rec?.status)
  if (meta) {
    const times = rec.checkIn
      ? ` · ${formatTime12h(rec.checkIn)}${rec.checkOut ? ` – ${formatTime12h(rec.checkOut)}` : ''}`
      : ''
    return { label: meta.short, tone: meta.tone, title: `${meta.label}${times}` }
  }
  if (emp.joinDate && day.iso < emp.joinDate) return { label: 'NA', tone: 'na', title: 'Before joining' }
  if (day.iso > today) return { label: '', tone: 'future', title: 'Upcoming' }
  if (day.isSunday) return { label: 'WO', tone: 'off', title: 'Weekly off' }
  return { label: '–', tone: 'empty', title: 'Not marked' }
}

function MonthlyAttendanceGrid({ employees, allRecords, month, onCellClick }) {
  const days = useMemo(() => daysOfMonth(month), [month])
  const today = toISODate()

  // employeeId -> date -> record, for this month only.
  const byEmployee = useMemo(() => {
    const map = {}
    allRecords.forEach((rec) => {
      if (!rec.date?.startsWith(month)) return
      ;(map[rec.employeeId] ||= {})[rec.date] = rec
    })
    return map
  }, [allRecords, month])

  return (
    <div className={styles.wrap}>
      <div className={styles.scroller}>
        <table className={styles.grid}>
          <thead>
            <tr>
              <th className={`${styles.stickyNo} ${styles.headCell}`}>#</th>
              <th className={`${styles.stickyEmp} ${styles.headCell}`}>Employee</th>
              <th className={styles.headCell}>Department</th>
              <th className={styles.headCell}>Emp Status</th>
              {days.map((d) => (
                <th
                  key={d.iso}
                  className={`${styles.dayHead} ${d.iso === today ? styles.todayHead : ''}`}
                >
                  <span className={styles.dayNum}>{d.day}</span>
                  <span className={styles.dayName}>{d.weekday}</span>
                </th>
              ))}
              <th className={`${styles.headCell} ${styles.totalHead}`} title="Present, late and half days">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp, index) => {
              const recs = byEmployee[emp.id] || {}
              const attended = Object.values(recs).filter((r) => ATTENDED.includes(r.status)).length
              const empStatus = emp.status === 'Inactive' ? 'Ex-Employee' : emp.status || 'Active'
              return (
                <tr key={emp.id}>
                  <td className={styles.stickyNo}>
                    <span className={styles.rowNo}>{index + 1}</span>
                  </td>
                  <td className={styles.stickyEmp}>
                    <Link to={`/employees/${emp.id}`} className={styles.person}>
                      <Avatar name={emp.name} size="sm" src={emp.photoURL} viewable={false} />
                      <span className={styles.personText}>
                        <span className={styles.name}>{emp.name}</span>
                        <span className={styles.code}>{emp.code}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    {emp.department ? <span className={styles.dept}>{emp.department}</span> : '—'}
                  </td>
                  <td>
                    <Badge tone={statusTone(emp.status || 'Active')}>{empStatus}</Badge>
                  </td>
                  {days.map((d) => {
                    const rec = recs[d.iso]
                    const cell = cellFor(emp, d, rec, today)
                    const canEdit = Boolean(onCellClick) && d.iso <= today
                    return (
                      <td key={d.iso} className={`${styles.dayCell} ${d.iso === today ? styles.todayCell : ''}`}>
                        {onCellClick ? (
                          <button
                            type="button"
                            className={`${styles.mark} ${styles[cell.tone] || ''}`}
                            title={`${emp.name} · ${d.iso} · ${cell.title}${canEdit ? ' (click to edit)' : ''}`}
                            onClick={() => onCellClick(emp, d.iso, rec || null)}
                            disabled={!canEdit}
                          >
                            {cell.label}
                          </button>
                        ) : (
                          <span
                            className={`${styles.mark} ${styles.markStatic} ${styles[cell.tone] || ''}`}
                            title={`${emp.name} · ${d.iso} · ${cell.title}`}
                          >
                            {cell.label}
                          </span>
                        )}
                      </td>
                    )
                  })}
                  <td className={styles.totalCell}>{attended}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default MonthlyAttendanceGrid
