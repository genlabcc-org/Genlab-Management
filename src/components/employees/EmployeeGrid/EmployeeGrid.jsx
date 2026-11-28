import EmployeeCard from './EmployeeCard.jsx'
import styles from './EmployeeGrid.module.css'

function EmployeeGrid({ employees, onRemove }) {
  return (
    <div className={styles.grid}>
      {employees.map((emp) => (
        <EmployeeCard key={emp.id} employee={emp} onRemove={onRemove} />
      ))}
    </div>
  )
}

export default EmployeeGrid
