import { ATTENDANCE_STATUSES } from '../../../constants/attendance.js'
import styles from './AttendanceTable.module.css'

function StatusPicker({ value, onChange }) {
  return (
    <div className={styles.picker} role="radiogroup" aria-label="Attendance status">
      {ATTENDANCE_STATUSES.map((status) => {
        const active = value === status.id
        return (
          <button
            key={status.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={status.label}
            className={`${styles.option} ${active ? `${styles.optionActive} ${styles[status.tone]}` : ''}`}
            onClick={() => onChange(active ? null : status.id)}
          >
            {status.short}
          </button>
        )
      })}
    </div>
  )
}

export default StatusPicker
