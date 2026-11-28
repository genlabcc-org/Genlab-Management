import Logo from '../Logo/Logo.jsx'
import styles from './FullPageLoader.module.css'

function FullPageLoader() {
  return (
    <div className={styles.loader} role="status" aria-label="Loading">
      <Logo />
      <span className={styles.bar}>
        <span className={styles.fill} />
      </span>
    </div>
  )
}

export default FullPageLoader
