import { useMemo, useState } from 'react'
import { CalendarDays, HelpCircle } from 'lucide-react'
import Button from '../../common/Button/Button.jsx'
import { SelectInput, TextInput, TextareaInput } from '../../common/FormField/FormField.jsx'
import { dbErrorMessage } from '../../../utils/dbError.js'
import styles from './CreateLeaveForm.module.css'

const LEAVE_TYPES = [
  'Casual Leave',
  'Sick Leave',
  'Earned Leave',
  'Compensatory Off',
  'Maternity / Paternity Leave',
  'Loss of Pay',
]

const LEAVE_PERIODS = [
  { value: 'partial', label: 'Partial' },
  { value: 'single', label: 'Single' },
  { value: 'multiple', label: 'Multiple' },
]

const PARTIAL_SESSIONS = [
  { value: 'first-half', label: 'First Half (Morning)' },
  { value: 'second-half', label: 'Second Half (Afternoon)' },
]

const initialValues = () => ({
  leaveType: '',
  leavePeriod: 'single',
  date: '',
  endDate: '',
  partialSession: 'first-half',
  reason: '',
})

function countDaysInclusive(start, end) {
  if (!start || !end) return 0
  const s = new Date(`${start}T00:00:00`)
  const e = new Date(`${end}T00:00:00`)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0
  return Math.round((e - s) / 86400000) + 1
}

function validate(values) {
  const errors = {}
  if (!values.leaveType) errors.leaveType = 'Please select a leave type.'
  if (!values.leavePeriod) errors.leavePeriod = 'Please choose a leave period.'

  if (values.leavePeriod === 'multiple') {
    if (!values.date) errors.date = 'Select a start date.'
    if (!values.endDate) errors.endDate = 'Select an end date.'
    else if (values.date && values.endDate < values.date) {
      errors.endDate = 'End date must be on or after the start date.'
    }
  } else {
    if (!values.date) errors.date = 'Please select a date.'
  }

  if (!values.reason.trim()) errors.reason = 'Please enter a reason for leave.'
  return errors
}

function CreateLeaveForm({ onCancel, onSave, embedded = false }) {
  const [values, setValues] = useState(initialValues)
  const [errors, setErrors] = useState({})
  const [showPeriodHint, setShowPeriodHint] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const multiDayCount = useMemo(
    () => (values.leavePeriod === 'multiple' ? countDaysInclusive(values.date, values.endDate) : 0),
    [values.leavePeriod, values.date, values.endDate],
  )

  const handleChange = (e) => {
    const { name, value } = e.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const handlePeriodChange = (period) => {
    setValues((prev) => ({ ...prev, leavePeriod: period }))
    setErrors((prev) => ({ ...prev, leavePeriod: undefined, date: undefined, endDate: undefined }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isSaving) return
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSubmitError('')
    setIsSaving(true)
    try {
      await onSave?.(values)
      setValues(initialValues())
      setErrors({})
    } catch (error) {
      setSubmitError(dbErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    if (isSaving) return
    setValues(initialValues())
    setErrors({})
    setSubmitError('')
    onCancel?.()
  }

  const formContent = (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
        {/* Leave Type */}
        <div className={styles.row}>
          <label htmlFor="leave-type" className={styles.label}>
            Leave Type<span className={styles.required}>*</span>
          </label>
          <div className={styles.controlWrap}>
            <SelectInput
              id="leave-type"
              name="leaveType"
              placeholder="Select Leave Type"
              options={LEAVE_TYPES}
              value={values.leaveType}
              onChange={handleChange}
              invalid={Boolean(errors.leaveType)}
            />
            {errors.leaveType && <p className={styles.error}>{errors.leaveType}</p>}
          </div>
        </div>

        {/* Leave Period */}
        <div className={styles.row}>
          <div className={styles.labelWithHelp}>
            <span id="leave-period-label" className={styles.label}>
              Leave Period
            </span>
            <span className={styles.helpWrap}>
              <button
                type="button"
                className={styles.helpBtn}
                aria-label="Leave period information"
                aria-expanded={showPeriodHint}
                onClick={() => setShowPeriodHint((prev) => !prev)}
                onMouseEnter={() => setShowPeriodHint(true)}
                onMouseLeave={() => setShowPeriodHint(false)}
              >
                <HelpCircle size={15} />
              </button>
              {showPeriodHint && (
                <div className={styles.tooltip} role="tooltip">
                  <strong>Partial:</strong> Half-day leave
                  <br />
                  <strong>Single:</strong> One full day
                  <br />
                  <strong>Multiple:</strong> Consecutive date range
                </div>
              )}
            </span>
            <span className={styles.required}>*</span>
          </div>

          <div className={styles.controlWrap}>
            <div
              className={styles.radioList}
              role="radiogroup"
              aria-labelledby="leave-period-label"
            >
              {LEAVE_PERIODS.map((option) => {
                const selected = values.leavePeriod === option.value
                return (
                  <label
                    key={option.value}
                    className={`${styles.radioOption} ${selected ? styles.radioSelected : ''}`}
                  >
                    <input
                      type="radio"
                      name="leavePeriod"
                      value={option.value}
                      checked={selected}
                      onChange={() => handlePeriodChange(option.value)}
                      className={styles.radioInput}
                    />
                    <span className={styles.radioDot} aria-hidden="true" />
                    <span className={styles.radioLabel}>{option.label}</span>
                  </label>
                )
              })}
            </div>
            {errors.leavePeriod && <p className={styles.error}>{errors.leavePeriod}</p>}
          </div>
        </div>

        {/* Date (adapts to Single / Partial / Multiple) */}
        {values.leavePeriod === 'multiple' ? (
          <div className={styles.row}>
            <label htmlFor="leave-date-start" className={styles.label}>
              Date<span className={styles.required}>*</span>
            </label>
            <div className={styles.controlWrap}>
              <div className={styles.dateRange}>
                <div className={styles.dateSubField}>
                  <span className={styles.subLabel}>From</span>
                  <TextInput
                    id="leave-date-start"
                    name="date"
                    type="date"
                    value={values.date}
                    onChange={handleChange}
                    invalid={Boolean(errors.date)}
                  />
                  {errors.date && <p className={styles.error}>{errors.date}</p>}
                </div>
                <div className={styles.dateSubField}>
                  <span className={styles.subLabel}>To</span>
                  <TextInput
                    id="leave-date-end"
                    name="endDate"
                    type="date"
                    min={values.date || undefined}
                    value={values.endDate}
                    onChange={handleChange}
                    invalid={Boolean(errors.endDate)}
                  />
                  {errors.endDate && <p className={styles.error}>{errors.endDate}</p>}
                </div>
              </div>
              {multiDayCount > 0 && (
                <span className={styles.durationPill}>
                  {multiDayCount} {multiDayCount === 1 ? 'day' : 'days'} selected
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className={styles.row}>
            <label htmlFor="leave-date" className={styles.label}>
              Date<span className={styles.required}>*</span>
            </label>
            <div className={styles.controlWrap}>
              <div className={values.leavePeriod === 'partial' ? styles.dateRange : undefined}>
                <div className={styles.dateSubField}>
                  <TextInput
                    id="leave-date"
                    name="date"
                    type="date"
                    placeholder="Date"
                    value={values.date}
                    onChange={handleChange}
                    invalid={Boolean(errors.date)}
                  />
                  {errors.date && <p className={styles.error}>{errors.date}</p>}
                </div>

                {values.leavePeriod === 'partial' && (
                  <div className={styles.dateSubField}>
                    <SelectInput
                      id="leave-partial-session"
                      name="partialSession"
                      aria-label="Half-day session"
                      options={PARTIAL_SESSIONS}
                      value={values.partialSession}
                      onChange={handleChange}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reason for leave */}
        <div className={styles.row}>
          <label htmlFor="leave-reason" className={styles.label}>
            Reason for leave<span className={styles.required}>*</span>
          </label>
          <div className={styles.controlWrap}>
            <TextareaInput
              id="leave-reason"
              name="reason"
              rows={4}
              placeholder="Write your reason for leave..."
              value={values.reason}
              onChange={handleChange}
              invalid={Boolean(errors.reason)}
            />
            {errors.reason && <p className={styles.error}>{errors.reason}</p>}
          </div>
        </div>

        {/* Actions */}
        <footer className={styles.footer}>
          {submitError && (
            <p className={styles.error} role="alert">
              {submitError}
            </p>
          )}
          <Button variant="soft" onClick={handleCancel} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" variant="ink" disabled={isSaving}>
            {isSaving ? 'Applying...' : 'Apply'}
          </Button>
        </footer>
      </form>
  )

  if (embedded) return formContent

  return (
    <section className={styles.card} aria-labelledby="create-leave-title">
      <header className={styles.cardHeader}>
        <div className={styles.titleGroup}>
          <span className={styles.headerIcon} aria-hidden="true">
            <CalendarDays size={20} strokeWidth={2} />
          </span>
          <div>
            <h2 id="create-leave-title" className={styles.cardTitle}>
              Create Leave
            </h2>
            <p className={styles.cardSubtitle}>Fill in your leave details and reason below.</p>
          </div>
        </div>
      </header>
      {formContent}
    </section>
  )
}

export default CreateLeaveForm
