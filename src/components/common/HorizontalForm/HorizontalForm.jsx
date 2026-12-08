import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, HelpCircle, Info } from 'lucide-react'
import styles from './HorizontalForm.module.css'

/**
 * Accessible info toggletip for form field labels.
 * Reveals help text on click, hover, or focus and dismisses on Escape / outside pointer.
 */
export function InfoTip({ label, text, iconVariant = 'info' }) {
  const [open, setOpen] = useState(false)
  const tipId = useId()
  const wrapRef = useRef(null)
  const TipIcon = iconVariant === 'help' ? HelpCircle : Info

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

  return (
    <span
      ref={wrapRef}
      className={styles.infoWrap}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className={styles.infoBtn}
        aria-label={`More about ${label}`}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        <TipIcon size={14} aria-hidden="true" />
      </button>
      {open && (
        <span id={tipId} role="tooltip" className={styles.infoTooltip}>
          {text}
        </span>
      )}
    </span>
  )
}

/**
 * Horizontal label-and-control row for structured admin forms.
 * Uses semantic <fieldset>/<legend> when wrapping multiple grouped controls.
 */
export function FieldRow({
  label,
  htmlFor,
  required = false,
  info,
  infoVariant = 'info',
  error,
  errorId,
  asFieldset = false,
  children,
}) {
  const labelContent = (
    <span className={`${styles.rowLabelText} ${required ? styles.rowLabelRequired : ''}`}>
      <span>
        {label}
        {required && (
          <span className={styles.requiredMark} aria-hidden="true">
            *
          </span>
        )}
      </span>
      {info && <InfoTip label={label} text={info} iconVariant={infoVariant} />}
    </span>
  )

  if (asFieldset) {
    return (
      <fieldset className={styles.fieldsetReset}>
        <legend className={styles.srOnly}>{label}</legend>
        <div className={styles.fieldRow}>
          <div className={styles.rowLabel}>{labelContent}</div>
          <div className={styles.rowControlCol}>
            {children}
            {error && (
              <p id={errorId} className={styles.errorText}>
                {error}
              </p>
            )}
          </div>
        </div>
      </fieldset>
    )
  }

  return (
    <div className={styles.fieldRow}>
      <label htmlFor={htmlFor} className={styles.rowLabel}>
        {labelContent}
      </label>
      <div className={styles.rowControlCol}>
        {children}
        {error && (
          <p id={errorId} className={styles.errorText}>
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * Select-or-type combobox allowing users to pick a suggested option or enter a custom value.
 */
export function SelectOrTypeCombobox({
  id,
  name,
  value,
  options = [],
  placeholder = 'Select or type to add',
  emptyMessage = 'Type a custom value above',
  ariaLabel = 'Suggestions',
  autoComplete,
  required = false,
  onChange,
  invalid = false,
  errorId,
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const listId = useId()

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

  const normalizedOptions = options
    .map((opt) =>
      typeof opt === 'string'
        ? { value: opt, label: opt, sublabel: '' }
        : {
            value: String(opt?.value ?? opt?.label ?? ''),
            label: String(opt?.label ?? opt?.value ?? ''),
            sublabel: opt?.sublabel ? String(opt.sublabel) : '',
          },
    )
    .filter((opt) => opt.value)

  const trimmed = value.trim().toLowerCase()
  const exactMatch =
    Boolean(trimmed) &&
    normalizedOptions.some(
      (opt) => opt.value.toLowerCase() === trimmed || opt.label.toLowerCase() === trimmed,
    )
  const filtered =
    !trimmed || exactMatch
      ? normalizedOptions
      : normalizedOptions.filter(
          (opt) =>
            opt.label.toLowerCase().includes(trimmed) ||
            opt.sublabel.toLowerCase().includes(trimmed),
        )
  const visibleOptions = filtered.length ? filtered : normalizedOptions

  const pickOption = (nextVal) => {
    onChange({ target: { name, value: nextVal } })
    setOpen(false)
  }

  return (
    <div
      ref={wrapRef}
      className={styles.comboWrap}
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <div className={`${styles.comboBox} ${invalid ? styles.controlInvalid : ''}`}>
        <input
          id={id}
          name={name}
          type="text"
          role="combobox"
          autoComplete={autoComplete}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid && errorId ? errorId : undefined}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          onFocus={() => {
            if (normalizedOptions.length) setOpen(true)
          }}
          className={styles.comboInput}
        />
        <button
          type="button"
          className={styles.comboToggle}
          aria-label={`Show ${ariaLabel.toLowerCase()}`}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <ChevronDown
            size={16}
            className={`${styles.comboChevron} ${open ? styles.comboChevronOpen : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <ul id={listId} role="listbox" aria-label={ariaLabel} className={styles.comboMenu}>
          {visibleOptions.length ? (
            visibleOptions.map((opt) => {
              const isSelected = opt.value === value
              return (
                <li key={opt.value} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => pickOption(opt.value)}
                    className={`${styles.comboOption} ${isSelected ? styles.comboOptionActive : ''}`}
                  >
                    <span className={styles.comboOptionMain}>
                      <span>{opt.label}</span>
                      {opt.sublabel && <span className={styles.comboOptionSub}>{opt.sublabel}</span>}
                    </span>
                    {isSelected && <Check size={14} aria-hidden="true" />}
                  </button>
                </li>
              )
            })
          ) : (
            <li className={styles.comboEmpty}>{emptyMessage}</li>
          )}
        </ul>
      )}
    </div>
  )
}
