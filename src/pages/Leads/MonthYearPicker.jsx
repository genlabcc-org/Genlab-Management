import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { currentYearMonth, formatYearMonth, MONTHS_SHORT } from './leadsConstants.js'
import styles from './LeadsPage.module.css'

function computePopoverStyle(rect) {
  const gap = 6
  const margin = 10
  const popoverWidth = 264
  const estimatedHeight = 256
  const width = Math.min(popoverWidth, window.innerWidth - margin * 2)
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow

  let left = rect.left
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin)
  }
  if (left < margin) left = margin

  return {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    zIndex: 1200,
    ...(openUp
      ? { bottom: `${Math.round(window.innerHeight - rect.top + gap)}px` }
      : { top: `${Math.round(rect.bottom + gap)}px` }),
  }
}

function MonthYearPicker({ id, name, value = '', onChange, invalid, errorId }) {
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState(null)
  const [viewYear, setViewYear] = useState(() => {
    const parsedYear = Number(String(value).split('-')[0])
    return Number.isFinite(parsedYear) && parsedYear >= 2000
      ? parsedYear
      : new Date().getFullYear()
  })
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)

  const currentYm = useMemo(() => currentYearMonth(), [])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        (!popoverRef.current || !popoverRef.current.contains(e.target))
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
    if (!open) {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (rect) setPopoverStyle(computePopoverStyle(rect))
      const parsedYear = Number(String(value).split('-')[0])
      setViewYear(
        Number.isFinite(parsedYear) && parsedYear >= 2000 ? parsedYear : new Date().getFullYear(),
      )
    }
    setOpen((prev) => !prev)
  }

  const pickMonth = (ym) => {
    setOpen(false)
    onChange?.({ target: { name, value: ym } })
  }

  const display = formatYearMonth(value)

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && errorId ? errorId : undefined}
        onClick={toggleOpen}
        className={`${styles.monthTrigger} ${open ? styles.monthTriggerOpen : ''} ${
          !display ? styles.monthPlaceholder : ''
        } ${invalid ? styles.controlInvalid : ''}`}
      >
        <span>{display || 'Select month & year'}</span>
        <CalendarDays size={16} className={styles.monthIcon} aria-hidden="true" />
      </button>

      {open &&
        popoverStyle &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            role="dialog"
            aria-label="Choose month of contact"
            className={styles.monthPopover}
          >
            <div className={styles.monthHeader}>
              <button
                type="button"
                className={styles.monthNavBtn}
                onClick={() => setViewYear((y) => y - 1)}
                aria-label="Previous year"
              >
                <ChevronLeft size={16} />
              </button>
              <span className={styles.monthYearLabel}>{viewYear}</span>
              <button
                type="button"
                className={styles.monthNavBtn}
                onClick={() => setViewYear((y) => y + 1)}
                aria-label="Next year"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className={styles.monthGrid}>
              {MONTHS_SHORT.map((label, idx) => {
                const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`
                const isSelected = ym === value
                const isCurrent = ym === currentYm
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => pickMonth(ym)}
                    className={`${styles.monthCell} ${isCurrent ? styles.monthCellCurrent : ''} ${
                      isSelected ? styles.monthCellSelected : ''
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            <div className={styles.monthFooter}>
              <button type="button" className={styles.monthFooterBtn} onClick={() => pickMonth('')}>
                Clear
              </button>
              <button
                type="button"
                className={`${styles.monthFooterBtn} ${styles.monthFooterCurrent}`}
                onClick={() => pickMonth(currentYm)}
              >
                This month
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export default MonthYearPicker
