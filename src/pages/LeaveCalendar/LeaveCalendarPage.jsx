import { useState } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid, List, Pencil, Plus, Trash2 } from 'lucide-react'
import { holidaysForYear, isSundayISO } from '../../utils/attendanceStatus.js'
import Button from '../../components/common/Button/Button.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useHolidays } from '../../hooks/useHolidays.js'
import { saveHoliday } from '../../services/db/holidaysService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import { addDays, formatDate, toISODate } from '../../utils/date.js'
import styles from './LeaveCalendarPage.module.css'

const TYPES = {
  public: 'Public holiday',
  company: 'Company holiday',
  optional: 'Optional holiday',
}
const TYPE_OPTIONS = Object.entries(TYPES).map(([value, label]) => ({ value, label }))
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' })
const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Date(2000, index, 1).toLocaleString('en-GB', { month: 'long' }),
)

function Month({ year, month, today, holidays, onOpen }) {
  const start = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const current = today.startsWith(toISODate(start).slice(0, 7))

  function moveFocus(event, index) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    if (!step) return
    event.preventDefault()
    event.currentTarget.parentElement.children[index + step]?.focus()
  }

  return (
    <section className={styles.month} aria-label={MONTHS[month]}>
      <div className={styles.monthHeading}>
        <h2>{MONTHS[month]}</h2>
        {current && <span className={styles.current}>Current month</span>}
      </div>
      <div className={styles.week} aria-hidden="true">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className={styles.days}>
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1
          const localDate = new Date(year, month, day)
          const date = toISODate(localDate)
          const sunday = localDate.getDay() === 0
          const holiday = holidays.find((item) => item.date === date)
          const label = holiday
            ? `${fullDate.format(localDate)}, ${holiday.name}, ${TYPES[holiday.type]}`
            : sunday
              ? `${fullDate.format(localDate)}, weekly holiday. Add a named holiday`
              : `Add holiday on ${fullDate.format(localDate)}`
          return (
            <button
              key={day}
              type="button"
              className={styles.day}
              style={day === 1 ? { gridColumnStart: start.getDay() + 1 } : undefined}
              data-sunday={sunday || undefined}
              data-type={holiday?.type}
              aria-current={date === today ? 'date' : undefined}
              aria-label={label}
              title={label}
              tabIndex={(current ? date === today : day === 1) ? 0 : -1}
              onKeyDown={(event) => moveFocus(event, i)}
              onClick={() => onOpen(date)}
            >
              {day}
            </button>
          )
        })}
      </div>
      <div className={styles.monthEvents}>
        {holidays.length === 0 && <span>Sundays only</span>}
        {holidays.map(({ date, name, type }) => (
          <button key={date} data-type={type} onClick={() => onOpen(date)} title={`${name} · ${TYPES[type]}`}>
            <span className={styles.dateNumber}>{date.slice(-2)}</span>
            <span className={styles.name}>{name}</span>
            <Pencil size={13} aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  )
}

function HolidayEditor({ initial, holidays, onSaved, onClose }) {
  const [draft, setDraft] = useState(initial)
  const [removing, setRemoving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const editing = Boolean(initial.id)
  const duplicate = holidays.some((item) => item.id !== initial.id && item.date === draft.date)
  const change = ({ target }) => setDraft({ ...draft, [target.name]: target.value })

  async function save(replacement) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await saveHoliday(initial, replacement)
      onSaved(replacement)
    } catch (err) {
      setError(dbErrorMessage(err))
      setSaving(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (draft.name.trim() && !duplicate) save(draft)
  }

  return (
    <Modal
      open
      width={440}
      title={removing ? 'Remove holiday?' : editing ? 'Edit holiday' : 'Add holiday'}
      subtitle="All holiday types apply to every employee’s attendance calendar."
      onClose={saving ? undefined : onClose}
      footer={removing ? (
        <>
          <Button variant="soft" disabled={saving} onClick={() => setRemoving(false)}>Cancel</Button>
          <Button variant="danger" disabled={saving} onClick={() => save(null)}>{saving ? 'Removing…' : 'Remove holiday'}</Button>
        </>
      ) : (
        <>
          {editing && (
            <Button className={styles.remove} variant="danger" icon={Trash2} disabled={saving} onClick={() => setRemoving(true)}>
              Remove
            </Button>
          )}
          <Button variant="soft" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" form="holiday" disabled={saving || !draft.name.trim() || duplicate}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add holiday'}
          </Button>
        </>
      )}
    >
      {removing ? (
        <p className={styles.question}>Remove {initial.name} on {formatDate(initial.date)} from the calendar?</p>
      ) : (
        <form id="holiday" className={styles.form} onSubmit={submit}>
          <FormField label="Holiday name" htmlFor="holiday-name" required>
            <TextInput disabled={saving} id="holiday-name" name="name" autoFocus required maxLength={80}
              placeholder="e.g. Founders’ Day" value={draft.name} onChange={change} />
          </FormField>
          <FormField label="Date" htmlFor="holiday-date" required
            hint={isSundayISO(draft.date) && 'Sunday is already a holiday. Adding a name won’t count it twice.'}
            error={duplicate && 'This date already has a holiday. Choose another date.'}>
            <TextInput disabled={saving} type="date" id="holiday-date" name="date" value={draft.date} onChange={change} invalid={duplicate} />
          </FormField>
          <FormField label="Holiday type" htmlFor="holiday-type">
            <SelectInput disabled={saving} id="holiday-type" name="type" options={TYPE_OPTIONS} value={draft.type} onChange={change} />
          </FormField>
        </form>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </Modal>
  )
}

export default function LeaveCalendarPage() {
  const today = toISODate()
  const currentYear = Number(today.slice(0, 4))
  const [year, setYear] = useState(currentYear)
  const [list, setList] = useState(false)
  const { permissions } = useAuth()
  const { holidays, loading, error } = useHolidays()
  const [selected, setSelected] = useState(null)
  const entries = holidaysForYear(year, holidays)
  const named = entries.filter((item) => item.type !== 'weekly')
  const next = entries.find((item) => item.date >= today)

  function openDate(date) {
    setSelected(named.find((item) => item.date === date) || { date, name: '', type: 'company' })
  }

  function addHoliday() {
    let date = year === currentYear ? today : `${year}-01-01`
    // Start on an available date, even if today is already a holiday.
    for (const entry of entries) {
      if (entry.date === date) date = addDays(date, 1)
    }
    if (date > `${year}-12-31`) date = `${year}-01-01`
    setSelected({ date, name: '', type: 'company' })
  }

  if (Array.isArray(permissions) && !permissions.includes('people-leaves')) {
    return <EmptyState title="Leave Management access required" />
  }
  if (loading || error) return <DataStatus loading={loading} error={error} label="Loading holidays" />

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <div>
            <h1>Annual Leave Calendar</h1>
            <p aria-live="polite">
              {entries.length} holidays in {year}
              {next && (
                <> · {next.date === today ? 'Today' : 'Next'} — {next.name}, {formatDate(next.date, { day: 'numeric', month: 'short' })}</>
              )}
            </p>
          </div>
          <Button variant="primary" icon={Plus} onClick={addHoliday}>Add holiday</Button>
        </div>
        <div className={styles.toolbar}>
          <div className={styles.year}>
            <IconButton icon={ChevronLeft} label="Previous year" onClick={() => setYear(year - 1)} disabled={year <= 1950} />
            <strong>{year}</strong>
            <IconButton icon={ChevronRight} label="Next year" onClick={() => setYear(year + 1)} disabled={year >= currentYear + 10} />
          </div>
          <div className={styles.legend}>
            <span data-type="weekly">Sunday holiday</span>
            {TYPE_OPTIONS.map(({ value, label }) => (
              <span key={value} data-type={value}>{label}</span>
            ))}
          </div>
          <div className={styles.views} role="group" aria-label="Calendar view">
            <button aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={14} />Year</button>
            <button aria-pressed={list} onClick={() => setList(true)}><List size={15} />List</button>
          </div>
        </div>
      </header>
      {list ? (
        <section className={styles.list} aria-label="Holiday list">
          <p className={styles.weekly}>Every Sunday is a weekly holiday.</p>
          {named.map(({ date, name, type }) => (
            <button key={date} data-type={type} onClick={() => openDate(date)}>
              <time dateTime={date}>{formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</time>
              <strong>{name}</strong>
              <span>{TYPES[type]}</span>
              <Pencil size={15} aria-hidden="true" />
            </button>
          ))}
        </section>
      ) : (
        <div className={styles.months}>
          {MONTHS.map((name, month) => (
            <Month key={name} year={year} month={month} today={today} onOpen={openDate}
              holidays={named.filter((item) => Number(item.date.slice(5, 7)) === month + 1)} />
          ))}
        </div>
      )}
      {selected && (
        <HolidayEditor initial={selected} holidays={holidays} onClose={() => setSelected(null)}
          onSaved={(holiday) => {
            if (holiday) setYear(Number(holiday.date.slice(0, 4)))
            setSelected(null)
          }} />
      )}
    </main>
  )
}
