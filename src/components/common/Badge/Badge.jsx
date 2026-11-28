import styles from './Badge.module.css'

function Badge({ children, tone = 'neutral', icon: Icon }) {
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      {Icon && <Icon size={12} strokeWidth={2.2} />}
      {children}
    </span>
  )
}

export default Badge
