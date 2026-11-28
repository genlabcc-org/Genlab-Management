import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import DataStatus from '../../common/DataStatus/DataStatus.jsx'
import styles from './RecentActivity.module.css'

/**
 * One "Recent activity" column. Shows a loader, an error, an empty prompt,
 * or the rows passed as children.
 */
function ActivityColumn({ title, icon: Icon, to, loading, error, isEmpty, emptyText, emptyAction, children }) {
  let body
  if (loading || error) body = <DataStatus loading={loading} error={error} rows={4} />
  else if (isEmpty)
    body = (
      <div className={styles.empty}>
        <p>{emptyText}</p>
        {emptyAction}
      </div>
    )
  else body = <ul className={styles.list}>{children}</ul>

  return (
    <div className={styles.column}>
      <Link to={to} className={styles.columnHeader}>
        <Icon size={16} />
        <span className={styles.columnTitle}>{title}</span>
        <ChevronRight size={16} className={styles.chevron} />
      </Link>
      {body}
    </div>
  )
}

export default ActivityColumn
