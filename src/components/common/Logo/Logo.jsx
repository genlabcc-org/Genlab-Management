import styles from './Logo.module.css'

function Logo({ showText = true, variant = 'dark' }) {
  return (
    <div className={`${styles.logo} ${styles[variant]}`}>
      <img
        src="/logo-black.svg"
        alt="GenLab logo"
        width={30}
        height={30}
        className={styles.markImg}
      />
      {showText && (
        <span className={styles.text}>
          GenLab <span className={styles.sub}>Management</span>
        </span>
      )}
    </div>
  )
}

export default Logo
