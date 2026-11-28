import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import styles from './StatsOverview.module.css'

function StatCard({ label, value, delta, note, icon: Icon, to, warn, loading }) {
  const content = (
    <>
      <header className={styles.cardHeader}>
        <span className={styles.label}>{label}</span>
        {to && <ChevronRight size={16} className={styles.arrow} />}
      </header>
      <div className={styles.cardBody}>
        <span className={styles.value}>
          <span className={styles.icon}>
            <Icon size={18} strokeWidth={2.2} />
          </span>
          {loading ? '–' : value}
        </span>
        <span className={`${styles.delta} ${warn ? styles.warn : ''}`}>
          {delta && <strong>{delta}</strong>}
          {delta && ' / '}
          {note}
        </span>
      </div>
    </>
  )

  return to ? (
    <Link to={to} className={styles.card}>
      {content}
    </Link>
  ) : (
    <article className={`${styles.card} ${styles.static}`}>{content}</article>
  )
}

export default StatCard
