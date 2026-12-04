import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Info } from 'lucide-react'
import { COUNTRY_CODES } from './customerOnboardingConstants.js'
import styles from './ClientOnboardingPage.module.css'

/**
 * Accessible info toggletip for form field labels.
 * Reveals help text on click, hover, or focus and dismisses on Escape / outside pointer.
 */
export function InfoTip({ label, text }) {
  const [open, setOpen] = useState(false)
  const tipId = useId()
  const wrapRef = useRef(null)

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
        <Info size={14} aria-hidden="true" />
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
 * Horizontal label-and-control row matching the customer onboarding layout.
 * Uses semantic <fieldset>/<legend> when wrapping multiple grouped controls.
 */
export function FieldRow({
  label,
  htmlFor,
  required = false,
  info,
  error,
  errorId,
  asFieldset = false,
  children,
}) {
  const labelContent = (
    <span className={`${styles.rowLabelText} ${required ? styles.rowLabelRequired : ''}`}>
      <span>
        {label}
        {required && <span className={styles.requiredMark} aria-hidden="true">*</span>}
      </span>
      {info && <InfoTip label={label} text={info} />}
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
 * Select-or-type combobox for Display Name with live suggestions from company/contact fields.
 */
export function DisplayNameCombobox({
  id,
  name,
  value,
  options,
  onChange,
  invalid,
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

  const filtered = options.filter(
    (opt) => !value.trim() || opt.toLowerCase().includes(value.trim().toLowerCase()),
  )
  const visibleOptions = filtered.length ? filtered : options

  const pickOption = (nextVal) => {
    onChange({ target: { name, value: nextVal } })
    setOpen(false)
  }

  return (
    <div ref={wrapRef} className={styles.comboWrap}>
      <div className={`${styles.comboBox} ${invalid ? styles.controlInvalid : ''}`}>
        <input
          id={id}
          name={name}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-required="true"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          placeholder="Select or type to add"
          value={value}
          onChange={onChange}
          onFocus={() => {
            if (options.length) setOpen(true)
          }}
          className={styles.comboInput}
        />
        <button
          type="button"
          className={styles.comboToggle}
          aria-label="Show display name suggestions"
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
        <ul id={listId} role="listbox" aria-label="Display name suggestions" className={styles.comboMenu}>
          {visibleOptions.length ? (
            visibleOptions.map((opt) => {
              const isSelected = opt === value
              return (
                <li key={opt} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => pickOption(opt)}
                    className={`${styles.comboOption} ${isSelected ? styles.comboOptionActive : ''}`}
                  >
                    <span>{opt}</span>
                    {isSelected && <Check size={14} aria-hidden="true" />}
                  </button>
                </li>
              )
            })
          ) : (
            <li className={styles.comboEmpty}>Type a name above or fill Company / Primary Contact</li>
          )}
        </ul>
      )}
    </div>
  )
}

/**
 * Unified country-code + tel input matching the Work Phone / Mobile split controls.
 */
export function PhoneSplitInput({
  id,
  codeName,
  numberName,
  codeValue,
  numberValue,
  placeholder,
  autoComplete,
  onChange,
  invalid,
  ariaLabel,
}) {
  return (
    <div className={`${styles.phoneGroup} ${invalid ? styles.controlInvalid : ''}`}>
      <select
        name={codeName}
        aria-label={`${ariaLabel} country code`}
        value={codeValue}
        onChange={onChange}
        className={styles.phoneCodeSelect}
      >
        {COUNTRY_CODES.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <span className={styles.phoneDivider} aria-hidden="true" />
      <input
        id={id}
        name={numberName}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={numberValue}
        onChange={onChange}
        aria-invalid={invalid || undefined}
        className={styles.phoneNumberInput}
      />
    </div>
  )
}
