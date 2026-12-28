import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DEPARTMENTS } from '../../../constants/employees.js'
import { toISODate } from '../../../utils/date.js'
import { SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './AttendanceToolbar.module.css'

const DEPARTMENT_OPTIONS = [{ value: 'all', label: 'All teams' }, ...DEPARTMENTS]

/** 'YYYY-MM' shifted by n months. */
function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function AttendanceToolbar({ month, onMonthChange, department, onDepartmentChange }) {
  const thisMonth = toISODate().slice(0, 7)

  return (
    <div className={styles.toolbar}>
      <div className={styles.monthNav}>
        <IconButton
          icon={ChevronLeft}
          label="Previous month"
          onClick={() => onMonthChange(addMonths(month, -1))}
        />
        <TextInput
          type="month"
          value={month}
          max={thisMonth}
          onChange={(e) => e.target.value && onMonthChange(e.target.value)}
          className={styles.monthPicker}
          aria-label="Pick a month"
        />
        <IconButton
          icon={ChevronRight}
          label="Next month"
          onClick={() => onMonthChange(addMonths(month, 1))}
          disabled={month >= thisMonth}
          className={month >= thisMonth ? styles.disabled : ''}
        />
      </div>

      <SelectInput
        value={department}
        onChange={(e) => onDepartmentChange(e.target.value)}
        options={DEPARTMENT_OPTIONS}
        className={styles.select}
        aria-label="Filter by team"
      />
    </div>
  )
}

export default AttendanceToolbar
