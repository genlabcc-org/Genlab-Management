import { LogIn, LogOut } from 'lucide-react'
import { statusMeta } from '../../../constants/attendance.js'
import { formatDuration, minutesBetween } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import StatusPicker from './StatusPicker.jsx'
import styles from './AttendanceTable.module.css'

function AttendanceRow({ employee, record, isToday, onStatusChange, onTimeChange, onPunch }) {
  const status = record?.status
  const meta = statusMeta(status)
  const timesDisabled = !status || status === 'absent' || status === 'leave'
  const worked = minutesBetween(record?.checkIn, record?.checkOut)

  const timeCell = (field) => {
    if (isToday && !timesDisabled && !record?.[field] && (field === 'checkIn' || record?.checkIn)) {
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
    return (
      <input
        type="time"
        className={styles.time}
        value={record?.[field] || ''}
        disabled={timesDisabled}
        onChange={(e) => onTimeChange(employee.id, field, e.target.value)}
        aria-label={`${field === 'checkIn' ? 'Check-in' : 'Check-out'} time for ${employee.name}`}
      />
    )
  }

  return (
    <tr>
      <td>
        <div className={styles.person}>
          <Avatar name={employee.name} size="sm" />
          <div>
            <p className={styles.name}>{employee.name}</p>
            <p className={styles.sub}>
              {employee.code} · {employee.role}
            </p>
          </div>
        </div>
      </td>
      <td className={styles.muted}>{employee.department}</td>
      <td>
        <StatusPicker value={status} onChange={(next) => onStatusChange(employee.id, next)} />
      </td>
      <td>{timeCell('checkIn')}</td>
      <td>{timeCell('checkOut')}</td>
      <td className={styles.hours}>{formatDuration(worked)}</td>
      <td>
        {meta ? (
          <Badge tone={meta.tone}>
            {meta.label}
            {record?.verifyMode ? ` · ${record.verifyMode}` : ''}
          </Badge>
        ) : (
          <Badge>Not marked</Badge>
        )}
      </td>
    </tr>
  )
}

export default AttendanceRow
