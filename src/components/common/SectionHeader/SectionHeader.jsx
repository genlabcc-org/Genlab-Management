import styles from './SectionHeader.module.css'

function SectionHeader({ title, actions }) {
  return (
    <div className={styles.header}>
      <h2 className={styles.title}>{title}</h2>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}

export default SectionHeader
