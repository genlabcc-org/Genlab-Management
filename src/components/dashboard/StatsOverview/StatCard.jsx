import { ChevronRight } from 'lucide-react'
import styles from './StatsOverview.module.css'

function StatCard({ label, value, delta, note, icon: Icon }) {
  return (
    <article className={styles.card}>
      <header className={styles.cardHeader}>
        <span className={styles.label}>{label}</span>
        <ChevronRight size={16} className={styles.arrow} />
      </header>
      <div className={styles.cardBody}>
        <span className={styles.value}>
          <span className={styles.icon}>
            <Icon size={18} strokeWidth={2.2} />
          </span>
          {value}
        </span>
        <span className={styles.delta}>
          <strong>{delta}</strong> / {note}
        </span>
      </div>
    </article>
  )
}

export default StatCard
