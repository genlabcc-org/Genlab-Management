import { useState } from 'react'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import { attendanceDayPill, manualReason } from '../../../utils/attendanceStatus.js'
import {
  currentTime,
  formatDate,
  formatDuration,
  formatTime12h,
  minutesBetween,
  toISODate,
} from '../../../utils/date.js'
import { dbErrorMessage } from '../../../utils/dbError.js'
import { manualAttendance, manualTimes } from '../../../utils/manualAttendance.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from './AttendanceEditModal.module.css'

/**
 * One employee's day, where an admin corrects or clears the times. `resolved` is the day's cell
 * from resolveAttendanceCell. `onDone(message)` is called after saving or clearing.
 */
function AttendanceEditModal({ employee, date, record, resolved, onClose, onDone }) {
  const { saveAttendance, clearAttendance } = useEmployees()
  const [times, setTimes] = useState(() =>
    manualTimes(record, employee.shiftTiming, date === toISODate()),
  )
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const pill = attendanceDayPill(resolved, date)
  const reason = manualReason(record)
  const worked = minutesBetween(times.checkIn, times.checkOut)

  const close = () => {
    if (!saving) onClose()
  }
  const change = (name) => (e) => {
    setTimes((prev) => ({ ...prev, [name]: e.target.value }))
    setError('')
  }

  const run = async (task, message) => {
    setSaving(true)
    setError('')
    try {
      await task()
      onDone(message)
    } catch (err) {
      setError(dbErrorMessage(err))
      setSaving(false)
    }
  }

  const submit = (e) => {
    e.preventDefault()
    const { error: problem, patch } = manualAttendance({
      date,
      checkIn: times.checkIn,
      checkOut: times.checkOut,
      record,
      shiftTiming: employee.shiftTiming,
      today: toISODate(),
      now: currentTime(),
    })
    if (problem) {
      setError(problem)
      return
    }
    run(
      () => saveAttendance(date, employee.id, patch),
      `Saved ${employee.name} on ${formatDate(date)} (${formatTime12h(times.checkIn)}${times.checkOut ? ` – ${formatTime12h(times.checkOut)}` : ''}).`,
    )
  }

  const clear = () =>
    run(
      () => clearAttendance(date, employee.id),
      `Cleared attendance for ${employee.name} on ${formatDate(date)}.`,
    )

  return (
    <Modal
      open
      onClose={close}
      title={employee.name}
      subtitle={formatDate(date, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
      width={440}
      footer={
        <>
          {record && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clear}
              disabled={saving}
              className={styles.clear}
              title="Remove this day's attendance"
            >
              Clear
            </Button>
          )}
          <Button type="submit" size="sm" form="attendance-edit-form" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="attendance-edit-form" onSubmit={submit} className={styles.form} noValidate>
        {(pill || worked != null) && (
          <div className={styles.summary}>
            {pill && <span className={styles[pill.tone]}>{pill.label}</span>}
            {worked != null && <span className={styles.worked}>{formatDuration(worked)}</span>}
          </div>
        )}
        <div className={styles.times}>
          <FormField label="Check in" htmlFor="attendance-checkin">
            <TextInput
              id="attendance-checkin"
              type="time"
              value={times.checkIn}
              onChange={change('checkIn')}
              disabled={saving}
            />
          </FormField>
          <div className={styles.checkOut}>
            <FormField label="Check out" htmlFor="attendance-checkout">
              <TextInput
                id="attendance-checkout"
                type="time"
                value={times.checkOut}
                onChange={change('checkOut')}
                disabled={saving}
              />
            </FormField>
            {times.checkOut && (
              <button
                type="button"
                className={styles.remove}
                onClick={() => setTimes((prev) => ({ ...prev, checkOut: '' }))}
                disabled={saving}
                aria-label="Remove check-out"
              >
                Remove
              </button>
            )}
          </div>
        </div>
        {reason && (
          <p className={styles.reason}>
            <span>Reason</span>
            {reason}
          </p>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

export default AttendanceEditModal
