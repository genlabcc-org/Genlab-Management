import styles from './SectionHeader.module.css'

/** `actions` and `action` are interchangeable (both render on the right). */
function SectionHeader({ title, subtitle, actions, action }) {
  const right = actions ?? action
  return (
    <div className={styles.header}>
      <div>
        <h2 className={styles.title}>{title}</h2>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {right && <div className={styles.actions}>{right}</div>}
    </div>
  )
}

export default SectionHeader
