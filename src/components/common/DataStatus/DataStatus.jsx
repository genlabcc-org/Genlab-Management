import { AlertTriangle } from 'lucide-react'
import { dbErrorMessage } from '../../../utils/dbError.js'
import styles from './DataStatus.module.css'

/** Loading placeholder or a read-error banner for Firestore-backed sections. */
function DataStatus({ loading, error, rows = 3, label = 'Loading…' }) {
  if (error) {
    return (
      <p className={styles.error} role="alert">
        <AlertTriangle size={16} />
        {dbErrorMessage(error)}
      </p>
    )
  }
  if (!loading) return null
  return (
    <div className={styles.loading} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className={styles.line} />
      ))}
    </div>
  )
}

export default DataStatus
