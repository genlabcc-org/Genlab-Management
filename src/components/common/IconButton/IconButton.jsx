import styles from './IconButton.module.css'

function IconButton({ icon: Icon, label, variant = 'surface', size = 16, className = '', ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`${styles.button} ${styles[variant]} ${className}`}
      {...rest}
    >
      <Icon size={size} strokeWidth={2} />
    </button>
  )
}

export default IconButton
