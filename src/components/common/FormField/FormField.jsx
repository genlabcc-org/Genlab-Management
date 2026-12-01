import styles from './FormField.module.css'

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

export function TextInput({ invalid, className = '', ...rest }) {
  return (
    <input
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

export function SelectInput({ invalid, options, placeholder, className = '', ...rest }) {
  return (
    <select
      className={`${styles.control} ${styles.select} ${invalid ? styles.invalid : ''} ${className}`}
      aria-invalid={invalid || undefined}
      {...rest}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map((option) => {
        const value = typeof option === 'string' ? option : option.value
        const label = typeof option === 'string' ? option : option.label
        return (
          <option key={value} value={value}>
            {label}
          </option>
        )
      })}
    </select>
  )
}
