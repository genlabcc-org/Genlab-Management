import styles from './Badge.module.css'

function Badge({ children, tone = 'neutral', icon: Icon, className = '' }) {
  return (
    <span className={`${styles.badge} ${styles[tone] || styles.neutral} ${className}`}>
      {Icon && <Icon size={12} strokeWidth={2.2} aria-hidden="true" />}
      {children}
    </span>
  )
}

export default Badge
