import { useCallback, useState } from 'react'
import { useEmployeeAttendance } from '../../../hooks/useAttendance.js'
import { checkMyself } from '../../../services/db/attendanceService.js'
import { formatDate, formatTime12h, toISODate } from '../../../utils/date.js'
import { REASON_MAX, selfPunchState } from '../../../utils/selfAttendance.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, TextareaInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import Toast from '../../common/Toast/Toast.jsx'

/**
 * Lets the signed-in employee check in or out for today without the device. A reason is always
 * needed. `children(label)` draws the button, so it fits the sidebar and the home tiles.
 */
function ManualCheckButton({ employeeId, className, title, children }) {
  const { records, loading, error: loadError } = useEmployeeAttendance(employeeId)
  const [opened, setOpened] = useState('') // the action being confirmed
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const today = toISODate()
  const { action, label } = selfPunchState(records.find((record) => record.date === today))
  const checkingIn = opened === 'check-in'

  const open = () => {
    setReason('')
    setError('')
    setOpened(action)
  }
  const close = () => {
    if (!saving) setOpened('')
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!reason.trim()) {
      setError('Please enter a reason.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { time } = await checkMyself(opened, reason.trim())
      setToast(`Checked ${checkingIn ? 'in' : 'out'} at ${formatTime12h(time)}.`)
      setOpened('')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={open}
        disabled={!action || loading || Boolean(loadError)}
        title={title ? label : undefined}
      >
        {children(label)}
      </button>

      <Modal
        open={Boolean(opened)}
        onClose={close}
        title={checkingIn ? 'Manual check-in' : 'Manual check-out'}
        subtitle={formatDate(today)}
        width={400}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="manual-check-form" disabled={saving}>
              {saving ? 'Saving…' : checkingIn ? 'Check in' : 'Check out'}
            </Button>
          </>
        }
      >
        <form id="manual-check-form" onSubmit={submit} noValidate>
          <FormField label="Reason" htmlFor="manual-check-reason" error={error} required>
            <TextareaInput
              id="manual-check-reason"
              rows={3}
              maxLength={REASON_MAX}
              placeholder="Enter reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (error) setError('')
              }}
              disabled={saving}
              autoFocus
            />
          </FormField>
        </form>
      </Modal>
      <Toast message={toast} onClose={clearToast} />
    </>
  )
}

export default ManualCheckButton
