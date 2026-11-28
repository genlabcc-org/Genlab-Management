import AttendanceRow from './AttendanceRow.jsx'
import styles from './AttendanceTable.module.css'

function AttendanceTable({ employees, records, isToday, onStatusChange, onTimeChange, onPunch }) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Employee</th>
            <th>Department</th>
            <th>Mark status</th>
            <th>Check in</th>
            <th>Check out</th>
            <th>Worked</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            <AttendanceRow
              key={emp.id}
              employee={emp}
              record={records[emp.id]}
              isToday={isToday}
              onStatusChange={onStatusChange}
              onTimeChange={onTimeChange}
              onPunch={onPunch}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default AttendanceTable
