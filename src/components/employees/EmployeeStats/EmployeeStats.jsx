import { useMemo } from 'react'
import { Palmtree, UserCheck, UserPlus, Users } from 'lucide-react'
import styles from './EmployeeStats.module.css'

function EmployeeStats({ employees }) {
  const stats = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7)
    return [
      { id: 'total', label: 'Total employees', value: employees.length, icon: Users },
      { id: 'active', label: 'Active', value: employees.filter((e) => e.status === 'Active').length, icon: UserCheck },
      { id: 'leave', label: 'On leave', value: employees.filter((e) => e.status === 'On leave').length, icon: Palmtree },
      { id: 'new', label: 'Joined this month', value: employees.filter((e) => e.joinDate?.startsWith(monthPrefix)).length, icon: UserPlus },
    ]
  }, [employees])

  return (
    <section className={styles.grid} aria-label="Employee summary">
      {stats.map(({ id, label, value, icon: Icon }) => (
        <article key={id} className={styles.card}>
          <span className={styles.icon}>
            <Icon size={18} strokeWidth={2.2} />
          </span>
          <div>
            <p className={styles.value}>{value}</p>
            <p className={styles.label}>{label}</p>
          </div>
        </article>
      ))}
    </section>
  )
}

export default EmployeeStats
