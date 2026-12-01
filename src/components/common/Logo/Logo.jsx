import styles from './Logo.module.css'

function Logo({ showText = true, showSub = true, stacked = false, variant = 'dark' }) {
  return (
    <div className={`${styles.logo} ${styles[variant]}`}>
      <img
        src="/logo-black.svg"
        alt="GenLab logo"
        width={30}
        height={30}
        className={styles.markImg}
      />
      {showText &&
        (stacked ? (
          <span className={styles.textStacked}>
            <span className={styles.text}>GenLab</span>
            {showSub && <span className={styles.subStacked}>Management</span>}
          </span>
        ) : (
          <span className={styles.text}>
            GenLab{showSub && <> <span className={styles.sub}>Management</span></>}
          </span>
        ))}
    </div>
  )
}

export default Logo
