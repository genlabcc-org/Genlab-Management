import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import styles from './FormField.module.css'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function parseISODate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month: m - 1, day: d }
}

function formatDisplayDate(iso) {
  const parsed = parseISODate(iso)
  if (!parsed) return ''
  return new Date(parsed.year, parsed.month, parsed.day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function toISO(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function FormField({ label, htmlFor, error, required, hint, children, className = '' }) {
  return (
    <div className={`${styles.field} ${className}`}>
      {label && (
        <label htmlFor={htmlFor} className={styles.label}>
          {label}
          {required && <span className={styles.required}>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className={styles.error}>{error}</p>
      ) : (
        hint && <p className={styles.hint}>{hint}</p>
      )}
    </div>
  )
}

function DatePickerInput({
  id,
  name,
  value = '',
  onChange,
  invalid,
  disabled,
  placeholder = 'Select date',
  className = '',
}) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [view, setView] = useState(() => {
    const parsed = parseISODate(value)
    if (parsed) return { year: parsed.year, month: parsed.month }
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const wrapRef = useRef(null)

  const todayIso = useMemo(() => {
    const now = new Date()
    return toISO(now.getFullYear(), now.getMonth(), now.getDate())
  }, [])

  const years = useMemo(() => {
    const current = new Date().getFullYear()
    const list = []
    for (let y = current + 10; y >= 1950; y -= 1) list.push(y)
    return list
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggleOpen = () => {
    if (disabled) return
    if (!open) {
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect) {
        const spaceBelow = window.innerHeight - rect.bottom
        const spaceAbove = rect.top
        setOpenUp(spaceBelow < 340 && spaceAbove > spaceBelow)
      }
      const parsed = parseISODate(value)
      if (parsed) {
        setView({ year: parsed.year, month: parsed.month })
      } else {
        const now = new Date()
        setView({ year: now.getFullYear(), month: now.getMonth() })
      }
    }
    setOpen((prev) => !prev)
  }

  const cells = useMemo(() => {
    const firstDay = new Date(view.year, view.month, 1).getDay()
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
    const arr = []
    for (let i = 0; i < firstDay; i += 1) arr.push(null)
    for (let day = 1; day <= daysInMonth; day += 1) {
      arr.push({ day, iso: toISO(view.year, view.month, day) })
    }
    return arr
  }, [view])

  const shiftMonth = (delta) => {
    setView((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const pickDate = (nextIso) => {
    setOpen(false)
    onChange?.({ target: { name, value: nextIso } })
  }

  const display = formatDisplayDate(value)

  return (
    <div ref={wrapRef} className={`${styles.selectWrap} ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={toggleOpen}
        className={`${styles.control} ${styles.selectTrigger} ${open ? styles.selectOpen : ''} ${
          !display ? styles.selectPlaceholder : ''
        } ${invalid ? styles.invalid : ''}`}
      >
        <span className={styles.selectValue}>{display || placeholder}</span>
        <CalendarDays size={16} className={styles.dateIcon} />
      </button>

      {open && (
        <div
          className={`${styles.datePopover} ${openUp ? styles.popoverUp : ''}`}
          role="dialog"
          aria-label="Choose date"
        >
          <div className={styles.dateHeader}>
            <button
              type="button"
              className={styles.dateNavBtn}
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>

            <div className={styles.dateSelects}>
              <select
                aria-label="Month"
                value={view.month}
                onChange={(e) => setView((prev) => ({ ...prev, month: Number(e.target.value) }))}
                className={styles.dateMiniSelect}
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m.slice(0, 3)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={view.year}
                onChange={(e) => setView((prev) => ({ ...prev, year: Number(e.target.value) }))}
                className={styles.dateMiniSelect}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className={styles.dateNavBtn}
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className={styles.dateWeekdays}>
            {WEEKDAYS.map((w) => (
              <span key={w} className={styles.dateWeekday}>
                {w}
              </span>
            ))}
          </div>

          <div className={styles.dateGrid}>
            {cells.map((cell, idx) => {
              if (!cell) return <span key={`e-${idx}`} />
              const isSelected = cell.iso === value
              const isToday = cell.iso === todayIso
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => pickDate(cell.iso)}
                  className={`${styles.dateDay} ${isToday ? styles.dateDayToday : ''} ${
                    isSelected ? styles.dateDaySelected : ''
                  }`}
                >
                  {cell.day}
                </button>
              )
            })}
          </div>

          <div className={styles.dateFooter}>
            {value ? (
              <button type="button" className={styles.dateFooterBtn} onClick={() => pickDate('')}>
                Clear
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className={`${styles.dateFooterBtn} ${styles.dateFooterToday}`}
              onClick={() => pickDate(todayIso)}
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function TextInput({ invalid, className = '', type, ...rest }) {
  if (type === 'date') {
    return <DatePickerInput invalid={invalid} className={className} {...rest} />
  }
  return (
    <input
      type={type}
      className={`${styles.control} ${invalid ? styles.invalid : ''} ${className}`}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}

export function TextareaInput({ invalid, className = '', rows = 4, ...rest }) {
  return (
    <textarea
      rows={rows}
      className={`${styles.control} ${styles.textarea} ${invalid ? styles.invalid : ''} ${className}`}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}

export function SelectInput({
  id,
  name,
  value = '',
  onChange,
  invalid,
  disabled,
  options = [],
  placeholder = 'Select an option',
  className = '',
  ...rest
}) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const wrapRef = useRef(null)

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt,
  )
  const selected = normalized.find((opt) => String(opt.value) === String(value))

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSelect = (nextValue) => {
    setOpen(false)
    if (String(nextValue) !== String(value)) {
      onChange?.({ target: { name, value: nextValue } })
    }
  }

  return (
    <div ref={wrapRef} className={`${styles.selectWrap} ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={() => {
          if (disabled) return
          if (!open) {
            const rect = wrapRef.current?.getBoundingClientRect()
            if (rect) {
              const spaceBelow = window.innerHeight - rect.bottom
              const spaceAbove = rect.top
              setOpenUp(spaceBelow < 260 && spaceAbove > spaceBelow)
            }
          }
          setOpen((prev) => !prev)
        }}
        className={`${styles.control} ${styles.selectTrigger} ${open ? styles.selectOpen : ''} ${
          !selected ? styles.selectPlaceholder : ''
        } ${invalid ? styles.invalid : ''}`}
        {...rest}
      >
        <span className={styles.selectValue}>{selected ? selected.label : placeholder}</span>
        <ChevronDown
          size={16}
          className={`${styles.selectChevron} ${open ? styles.selectChevronOpen : ''}`}
        />
      </button>

      {open && (
        <ul
          className={`${styles.selectMenu} ${openUp ? styles.popoverUp : ''}`}
          role="listbox"
          aria-labelledby={id}
        >
          {normalized.map((opt) => {
            const isActive = String(opt.value) === String(value)
            return (
              <li key={opt.value} role="option" aria-selected={isActive}>
                <button
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={`${styles.selectOption} ${isActive ? styles.selectOptionActive : ''}`}
                >
                  <span>{opt.label}</span>
                  {isActive && <Check size={15} className={styles.selectCheck} />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
