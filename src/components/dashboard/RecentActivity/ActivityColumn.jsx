import { ChevronRight } from 'lucide-react'
import styles from './RecentActivity.module.css'

function ActivityColumn({ title, icon: Icon, children }) {
  return (
    <div className={styles.column}>
      <button type="button" className={styles.columnHeader}>
        <Icon size={16} />
        <span className={styles.columnTitle}>{title}</span>
        <ChevronRight size={16} className={styles.chevron} />
      </button>
      <ul className={styles.list}>{children}</ul>
    </div>
  )
}

export default ActivityColumn
