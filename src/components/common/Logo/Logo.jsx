import styles from './Logo.module.css'

function Logo({ showText = true, variant = 'dark' }) {
  return (
    <div className={`${styles.logo} ${styles[variant]}`}>
      <span className={styles.mark} aria-hidden="true">
        <svg viewBox="0 0 32 32" width="20" height="20">
          <path
            d="M21.5 11.5A7 7 0 1 0 23 16h-6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {showText && (
        <span className={styles.text}>
          GenLab <span className={styles.sub}>Management</span>
        </span>
      )}
    </div>
  )
}

export default Logo
