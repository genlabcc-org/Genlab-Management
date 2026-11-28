import { STATS } from '../../../data/dashboardData.js'
import StatCard from './StatCard.jsx'
import styles from './StatsOverview.module.css'

function StatsOverview() {
  return (
    <section className={styles.grid} aria-label="Key metrics">
      {STATS.map((stat) => (
        <StatCard key={stat.id} {...stat} />
      ))}
    </section>
  )
}

export default StatsOverview
