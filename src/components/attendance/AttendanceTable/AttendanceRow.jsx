import { useState } from 'react'
import { LogIn, LogOut } from 'lucide-react'
import { statusMeta } from '../../../constants/attendance.js'
import { formatDuration, formatTime12h, minutesBetween } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import StatusPicker from './StatusPicker.jsx'
import styles from './AttendanceTable.module.css'

function AttendanceRow({ employee, record, isToday, onStatusChange, onTimeChange, onPunch }) {
  const [editingField, setEditingField] = useState(null)
  const status = record?.status
  const meta = statusMeta(status)
  const timesDisabled = !status || status === 'absent' || status === 'leave'
  const worked = minutesBetween(record?.checkIn, record?.checkOut)

  const timeCell = (field) => {
    if (timesDisabled) {
      return <span className={styles.timeEmpty}>—</span>
    }
    if (isToday && !record?.[field] && (field === 'checkIn' || record?.checkIn)) {
      return (
        <Button
          variant="soft"
          size="sm"
          icon={field === 'checkIn' ? LogIn : LogOut}
          onClick={() => onPunch(employee.id, field)}
        >
          {field === 'checkIn' ? 'Check in' : 'Check out'}
        </Button>
      )
    }
    if (editingField === field) {
      return (
        <input
          type="time"
          className={styles.time}
          value={record?.[field] || ''}
          onChange={(e) => onTimeChange(employee.id, field, e.target.value)}
          onBlur={() => setEditingField(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') setEditingField(null)
          }}
          autoFocus
          aria-label={`${field === 'checkIn' ? 'Check-in' : 'Check-out'} time for ${employee.name}`}
        />
      )
    }
    return (
      <button
        type="button"
        className={styles.time}
        onClick={() => setEditingField(field)}
        title={`Click to edit ${field === 'checkIn' ? 'check-in' : 'check-out'} time`}
      >
        {formatTime12h(record?.[field])}
      </button>
    )
  }

  return (
    <tr>
      <td className={styles.personCell}>
        <div className={styles.person}>
          <Avatar name={employee.name} size="sm" src={employee.photoURL} />
          <div>
            <p className={styles.name}>{employee.name}</p>
            <p className={styles.sub}>
              {employee.code} · {employee.role}
            </p>
          </div>
        </div>
      </td>
      <td data-label="Team" className={styles.muted}>
        {employee.department}
      </td>
      <td data-label="Mark status">
        <StatusPicker value={status} onChange={(next) => onStatusChange(employee.id, next)} />
      </td>
      <td data-label="Check in">{timeCell('checkIn')}</td>
      <td data-label="Check out">{timeCell('checkOut')}</td>
      <td data-label="Worked" className={styles.hours}>
        {formatDuration(worked)}
      </td>
      <td data-label="Status">
        {meta ? (
          <Badge tone={meta.tone}>{meta.label}</Badge>
        ) : (
          <Badge>Not marked</Badge>
        )}
      </td>
    </tr>
  )
}

export default AttendanceRow
