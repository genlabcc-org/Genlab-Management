import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Search, X } from 'lucide-react'
import Avatar from '../Avatar/Avatar.jsx'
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
const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i)

function parseISODate(iso) {
  const match = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) }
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

function parseTime24(val) {
  const match = String(val || '').trim().match(/^(\d{2}):(\d{2})/)
  if (!match) return null
  const h24 = Number(match[1])
  const m = Number(match[2])
  const period = h24 >= 12 ? 'PM' : 'AM'
  const hour12 = h24 % 12 || 12
  return { hour12, minute: m, period }
}

function toTime24(hour12, minute, period) {
  let h24 = hour12 % 12
  if (period === 'PM') h24 += 12
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function formatDisplayTime(val) {
  const parsed = parseTime24(val)
  if (!parsed) return ''
  return `${String(parsed.hour12).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')} ${parsed.period}`
}

function computePopoverStyle(rect, estimatedHeight, popoverWidth, matchWidth = false) {
  const gap = 6
  const margin = 10
  const minMenuWidth = matchWidth ? Math.max(rect.width, popoverWidth || 144) : popoverWidth
  const width = Math.min(minMenuWidth, window.innerWidth - margin * 2)
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow

  let left = rect.left
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin)
  }
  if (left < margin) left = margin

  const style = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    zIndex: 1200,
    ...(matchWidth ? { minWidth: `${Math.round(width)}px` } : {}),
  }

  if (openUp) {
    style.bottom = `${Math.round(window.innerHeight - rect.top + gap)}px`
  } else {
    style.top = `${Math.round(rect.bottom + gap)}px`
  }

  return style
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
  max,
  onChange,
  invalid,
  disabled,
  placeholder = 'Select date',
  className = '',
}) {
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState(null)
  const [view, setView] = useState(() => {
    const parsed = parseISODate(value)
    if (parsed) return { year: parsed.year, month: parsed.month }
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const wrapRef = useRef(null)
  const menuRef = useRef(null)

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
      if (
        wrapRef.current &&
        !wrapRef.current.contains(e.target) &&
        (!menuRef.current || !menuRef.current.contains(e.target))
      ) {
        setOpen(false)
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onResize = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const toggleOpen = () => {
    if (disabled) return
    if (!open) {
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect) {
        setPopoverStyle(computePopoverStyle(rect, 330, 280, false))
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

  const pickDate = (iso) => {
    if (iso && max && iso > max) return
    setOpen(false)
    if (iso !== value) {
      onChange?.({ target: { name, value: iso } })
    }
  }

  const shiftMonth = (delta) => {
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const cells = useMemo(() => {
    const firstWeekday = new Date(view.year, view.month, 1).getDay()
    const totalDays = new Date(view.year, view.month + 1, 0).getDate()
    const list = []
    for (let i = 0; i < firstWeekday; i += 1) list.push(null)
    for (let day = 1; day <= totalDays; day += 1) {
      list.push({ day, iso: toISO(view.year, view.month, day) })
    }
    return list
  }, [view.year, view.month])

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
        className={`${styles.control} ${styles.selectTrigger} ${open ? styles.selectOpen : ''} ${!display ? styles.selectPlaceholder : ''
          } ${invalid ? styles.invalid : ''}`}
      >
        <span className={styles.selectValue}>{display || placeholder}</span>
        <CalendarDays size={16} className={styles.dateIcon} />
      </button>

      {open &&
        popoverStyle &&
        createPortal(
          <div
            ref={menuRef}
            className={styles.datePopover}
            style={popoverStyle}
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
                  className={styles.dateMiniSelect}
                  value={view.month}
                  onChange={(e) => setView((v) => ({ ...v, month: Number(e.target.value) }))}
                >
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year"
                  className={styles.dateMiniSelect}
                  value={view.year}
                  onChange={(e) => setView((v) => ({ ...v, year: Number(e.target.value) }))}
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
                const isDisabled = Boolean(max && cell.iso > max)
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => pickDate(cell.iso)}
                    className={`${styles.dateDay} ${isToday ? styles.dateDayToday : ''} ${isSelected ? styles.dateDaySelected : ''
                      } ${isDisabled ? styles.dateDayDisabled : ''}`}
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
              {(!max || todayIso <= max) && (
                <button
                  type="button"
                  className={`${styles.dateFooterBtn} ${styles.dateFooterToday}`}
                  onClick={() => pickDate(todayIso)}
                >
                  Today
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function TimePickerInput({
  id,
  name,
  value = '',
  onChange,
  invalid,
  disabled,
  placeholder = 'Select time',
  className = '',
}) {
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState(null)
  const wrapRef = useRef(null)
  const menuRef = useRef(null)
  const hourListRef = useRef(null)
  const minListRef = useRef(null)

  const parsed = useMemo(() => parseTime24(value) || { hour12: 9, minute: 0, period: 'AM' }, [value])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(e.target) &&
        (!menuRef.current || !menuRef.current.contains(e.target))
      ) {
        setOpen(false)
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onResize = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const scrollToActive = (container) => {
      const activeEl = container?.querySelector('[data-active="true"]')
      if (activeEl) {
        container.scrollTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2
      }
    }
    scrollToActive(hourListRef.current)
    scrollToActive(minListRef.current)
  }, [open])

  const emit = (nextVal) => {
    if (nextVal !== value) {
      onChange?.({ target: { name, value: nextVal } })
    }
  }

  const toggleOpen = () => {
    if (disabled) return
    if (!open) {
      const rect = wrapRef.current?.getBoundingClientRect()
      if (rect) {
        setPopoverStyle(computePopoverStyle(rect, 316, 248, false))
      }
    }
    setOpen((prev) => !prev)
  }

  const pickNow = () => {
    const now = new Date()
    const nextVal = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    emit(nextVal)
    setOpen(false)
  }

  const display = formatDisplayTime(value)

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
        className={`${styles.control} ${styles.selectTrigger} ${open ? styles.selectOpen : ''} ${!display ? styles.selectPlaceholder : ''
          } ${invalid ? styles.invalid : ''}`}
      >
        <span className={styles.selectValue}>{display || placeholder}</span>
        <Clock size={16} className={styles.dateIcon} />
      </button>

      {open &&
        popoverStyle &&
        createPortal(
          <div
            ref={menuRef}
            className={styles.timePopover}
            style={popoverStyle}
            role="dialog"
            aria-label="Choose time"
          >
            <div className={styles.timeHeader}>
              <div className={styles.timePreview}>
                <span className={styles.timePreviewDigits}>
                  {String(parsed.hour12).padStart(2, '0')}
                  <span className={styles.timePreviewColon}>:</span>
                  {String(parsed.minute).padStart(2, '0')}
                </span>
              </div>

              <div className={styles.timePeriodSwitch} role="group" aria-label="AM or PM">
                {['AM', 'PM'].map((p) => {
                  const active = parsed.period === p
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`${styles.timePeriodBtn} ${active ? styles.timePeriodBtnActive : ''}`}
                      onClick={() => emit(toTime24(parsed.hour12, parsed.minute, p))}
                    >
                      {p}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className={styles.timeCols}>
              <div className={styles.timeCol}>
                <span className={styles.timeColLabel}>Hour</span>
                <div ref={hourListRef} className={styles.timeList}>
                  {HOURS_12.map((h) => {
                    const active = parsed.hour12 === h
                    return (
                      <button
                        key={h}
                        type="button"
                        data-active={active || undefined}
                        className={`${styles.timeItem} ${active ? styles.timeItemActive : ''}`}
                        onClick={() => emit(toTime24(h, parsed.minute, parsed.period))}
                      >
                        {String(h).padStart(2, '0')}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className={styles.timeDivider} aria-hidden="true" />

              <div className={styles.timeCol}>
                <span className={styles.timeColLabel}>Minute</span>
                <div ref={minListRef} className={styles.timeList}>
                  {MINUTES_60.map((m) => {
                    const active = parsed.minute === m
                    return (
                      <button
                        key={m}
                        type="button"
                        data-active={active || undefined}
                        className={`${styles.timeItem} ${active ? styles.timeItemActive : ''}`}
                        onClick={() => emit(toTime24(parsed.hour12, m, parsed.period))}
                      >
                        {String(m).padStart(2, '0')}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className={styles.dateFooter}>
              {value ? (
                <button
                  type="button"
                  className={styles.dateFooterBtn}
                  onClick={() => {
                    emit('')
                    setOpen(false)
                  }}
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              <div className={styles.timeFooterRight}>
                <button
                  type="button"
                  className={styles.dateFooterBtn}
                  onClick={pickNow}
                >
                  Now
                </button>
                <button
                  type="button"
                  className={`${styles.dateFooterBtn} ${styles.dateFooterToday}`}
                  onClick={() => {
                    if (!value) emit(toTime24(parsed.hour12, parsed.minute, parsed.period))
                    setOpen(false)
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export function TextInput({ invalid, className = '', type, ...rest }) {
  if (type === 'date') {
    return <DatePickerInput invalid={invalid} className={className} {...rest} />
  }
  if (type === 'time') {
    return <TimePickerInput invalid={invalid} className={className} {...rest} />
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
  searchable = false,
  searchPlaceholder = 'Search…',
  prefix = null,
  triggerLabel,
  hideTriggerAvatar = false,
  className = '',
  ...rest
}) {
  const [open, setOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [popoverStyle, setPopoverStyle] = useState(null)
  const wrapRef = useRef(null)
  const menuRef = useRef(null)

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt,
  )
  const selected = normalized.find((opt) => String(opt.value) === String(value))
  const visibleOptions = useMemo(() => {
    const q = searchable ? searchQuery.trim().toLowerCase() : ''
    if (!q) return normalized
    return normalized.filter((opt) =>
      [opt.label, opt.sublabel].some((v) => String(v || '').toLowerCase().includes(q)),
    )
  }, [normalized, searchable, searchQuery])

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (e) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(e.target) &&
        (!menuRef.current || !menuRef.current.contains(e.target))
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const handleResize = () => setOpen(false)
    const handleScroll = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [open])

  const handleSelect = (nextValue) => {
    setOpen(false)
    setSearchQuery('')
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
            setSearchQuery('')
            const rect = wrapRef.current?.getBoundingClientRect()
            if (rect) {
              setPopoverStyle(computePopoverStyle(rect, searchable ? 286 : 250, searchable ? 220 : 168, true))
            }
          }
          setOpen((prev) => !prev)
        }}
        className={`${styles.control} ${styles.selectTrigger} ${open ? styles.selectOpen : ''} ${!selected ? styles.selectPlaceholder : ''
          } ${invalid ? styles.invalid : ''}`}
        {...rest}
      >
        <span className={styles.selectValueWrap}>
          {prefix}
          {!hideTriggerAvatar && selected && (selected.avatar !== undefined || selected.avatarName) && (
            <Avatar
              name={selected.avatarName || selected.label}
              src={selected.avatar}
              size="sm"
              viewable={false}
              className={styles.selectAvatar}
            />
          )}
          <span className={styles.selectValue}>
            {triggerLabel !== undefined ? triggerLabel : selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`${styles.selectChevron} ${open ? styles.selectChevronOpen : ''}`}
        />
      </button>

      {open &&
        popoverStyle &&
        createPortal(
          <div ref={menuRef} className={styles.selectMenu} style={popoverStyle}>
            {searchable && (
              <div className={styles.selectSearchWrap}>
                <Search size={13} className={styles.selectSearchIcon} />
                <input
                  type="text"
                  className={styles.selectSearchInput}
                  placeholder={searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
              </div>
            )}
            <ul className={styles.selectList} role="listbox" aria-labelledby={id}>
              {visibleOptions.length === 0 ? (
                <li className={styles.selectEmpty}>No matches</li>
              ) : (
                visibleOptions.map((opt) => {
                  const isActive = String(opt.value) === String(value)
                  const hasAvatar = opt.avatar !== undefined || opt.avatarName
                  const toneClass = opt.tone ? styles[`selectOptionTone_${opt.tone}`] : ''
                  return (
                    <li key={opt.value} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => handleSelect(opt.value)}
                        className={`${styles.selectOption} ${toneClass} ${isActive ? styles.selectOptionActive : ''}`}
                      >
                        <span className={styles.selectOptionLead}>
                          {opt.tone && (
                            <span
                              className={`${styles.selectOptionDot} ${styles[`selectOptionDot_${opt.tone}`]}`}
                              aria-hidden="true"
                            />
                          )}
                          {hasAvatar && (
                            <Avatar
                              name={opt.avatarName || opt.label}
                              src={opt.avatar}
                              size="sm"
                              viewable={false}
                              className={styles.selectAvatar}
                            />
                          )}
                          <span className={styles.selectOptionText}>
                            <span>{opt.label}</span>
                            {opt.sublabel && <span className={styles.selectOptionSub}>{opt.sublabel}</span>}
                          </span>
                        </span>
                        {isActive && <Check size={15} className={styles.selectCheck} />}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}

export function MultiSelectInput({
  id,
  name,
  value = [],
  onChange,
  invalid,
  disabled,
  options = [],
  placeholder = 'Unassigned',
  searchPlaceholder = 'Search…',
  compact = false,
  prefix = null,
  className = '',
  ...rest
}) {
  const [open, setOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [popoverStyle, setPopoverStyle] = useState(null)
  const wrapRef = useRef(null)
  const menuRef = useRef(null)

  const selectedValues = useMemo(
    () => (Array.isArray(value) ? value.map((v) => String(v)) : []),
    [value],
  )
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues])

  const normalized = useMemo(
    () =>
      options
        .map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt))
        .filter((opt) => String(opt.value) !== ''),
    [options],
  )

  const selectedOptions = useMemo(
    () => selectedValues.map((val) => normalized.find((o) => String(o.value) === val)).filter(Boolean),
    [normalized, selectedValues],
  )

  const visibleOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return normalized
      .filter((opt) => {
        if (!q) return true
        return [opt.label, opt.sublabel].some((v) => String(v || '').toLowerCase().includes(q))
      })
      .sort((a, b) => {
        const aSel = selectedSet.has(String(a.value))
        const bSel = selectedSet.has(String(b.value))
        if (aSel !== bSel) return aSel ? -1 : 1
        return String(a.label || '').localeCompare(String(b.label || ''))
      })
  }, [normalized, searchQuery, selectedSet])

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (e) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(e.target) &&
        (!menuRef.current || !menuRef.current.contains(e.target))
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const handleResize = () => setOpen(false)
    const handleScroll = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [open])

  const emit = (nextValues) => {
    onChange?.({ target: { name, value: nextValues } })
  }

  const toggleValue = (optVal) => {
    const key = String(optVal)
    if (selectedSet.has(key)) {
      emit(selectedValues.filter((v) => v !== key))
    } else {
      emit([...selectedValues, key])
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
            setSearchQuery('')
            const rect = wrapRef.current?.getBoundingClientRect()
            if (rect) {
              setPopoverStyle(computePopoverStyle(rect, 290, 260, true))
            }
          }
          setOpen((prev) => !prev)
        }}
        className={`${styles.control} ${styles.multiTrigger} ${open ? styles.selectOpen : ''} ${
          selectedOptions.length === 0 ? styles.selectPlaceholder : ''
        } ${invalid ? styles.invalid : ''}`}
        title={
          compact && selectedOptions.length > 0
            ? selectedOptions.map((o) => o.label).join(', ')
            : undefined
        }
        {...rest}
      >
        {selectedOptions.length === 0 ? (
          <span className={styles.selectValueWrap}>
            {prefix}
            <span className={styles.selectValue}>{placeholder}</span>
          </span>
        ) : compact ? (
          <span className={styles.selectValueWrap}>
            <span className={styles.compactAvatarStack}>
              {selectedOptions.slice(0, 2).map((opt) => (
                <Avatar
                  key={opt.value}
                  name={opt.avatarName || opt.label}
                  src={opt.avatar}
                  size="sm"
                  viewable={false}
                  className={styles.compactAvatar}
                />
              ))}
            </span>
            <span className={styles.selectValue}>
              {selectedOptions.length === 1
                ? selectedOptions[0].label
                : `${selectedOptions[0].label.split(' ')[0]} +${selectedOptions.length - 1}`}
            </span>
          </span>
        ) : (
          <span className={styles.multiChips}>
            {selectedOptions.slice(0, 2).map((opt) => (
              <span key={opt.value} className={styles.multiChip}>
                <span className={styles.multiChipLabel}>{opt.label}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className={styles.multiChipRemove}
                  aria-label={`Remove ${opt.label}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleValue(opt.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      toggleValue(opt.value)
                    }
                  }}
                >
                  <X size={10} />
                </span>
              </span>
            ))}
            {selectedOptions.length > 2 && (
              <span className={styles.multiMore}>+{selectedOptions.length - 2}</span>
            )}
          </span>
        )}
        <ChevronDown
          size={16}
          className={`${styles.selectChevron} ${open ? styles.selectChevronOpen : ''}`}
        />
      </button>

      {open &&
        popoverStyle &&
        createPortal(
          <div ref={menuRef} className={styles.selectMenu} style={popoverStyle}>
            <div className={styles.selectSearchWrap}>
              <Search size={13} className={styles.selectSearchIcon} />
              <input
                type="text"
                className={styles.selectSearchInput}
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
              />
              {selectedValues.length > 0 && (
                <button
                  type="button"
                  className={styles.selectSearchClear}
                  onClick={() => emit([])}
                >
                  Clear
                </button>
              )}
            </div>
            <ul className={styles.selectList} role="listbox" aria-multiselectable="true" aria-labelledby={id}>
              {visibleOptions.length === 0 ? (
                <li className={styles.selectEmpty}>No matches</li>
              ) : (
                visibleOptions.map((opt) => {
                  const isActive = selectedSet.has(String(opt.value))
                  const hasAvatar = opt.avatar !== undefined || opt.avatarName
                  return (
                    <li key={opt.value} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => toggleValue(opt.value)}
                        className={`${styles.selectOption} ${isActive ? styles.selectOptionActive : ''}`}
                      >
                        <span className={styles.selectOptionLead}>
                          {hasAvatar && (
                            <Avatar
                              name={opt.avatarName || opt.label}
                              src={opt.avatar}
                              size="sm"
                              viewable={false}
                              className={styles.selectAvatar}
                            />
                          )}
                          <span className={styles.selectOptionText}>
                            <span>{opt.label}</span>
                            {opt.sublabel && <span className={styles.selectOptionSub}>{opt.sublabel}</span>}
                          </span>
                        </span>
                        <span
                          className={`${styles.multiCheckBox} ${isActive ? styles.multiCheckBoxActive : ''}`}
                          aria-hidden="true"
                        >
                          {isActive && <Check size={11} strokeWidth={3} />}
                        </span>
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}
