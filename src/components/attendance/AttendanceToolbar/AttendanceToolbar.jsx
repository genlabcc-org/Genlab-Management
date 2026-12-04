import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DEPARTMENTS } from '../../../constants/employees.js'
import { toISODate } from '../../../utils/date.js'
import Button from '../../common/Button/Button.jsx'
import { SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SearchInput from '../../common/SearchInput/SearchInput.jsx'
import styles from './AttendanceToolbar.module.css'

const DEPARTMENT_OPTIONS = [{ value: 'all', label: 'All departments' }, ...DEPARTMENTS]

/** 'YYYY-MM' shifted by n months. */
function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatMonth(month) {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function AttendanceToolbar({
  month,
  onMonthChange,
  query,
  onQueryChange,
  department,
  onDepartmentChange,
  actions,
  embedded = false,
}) {
  const thisMonth = toISODate().slice(0, 7)
  const isThisMonth = month === thisMonth

  return (
    <div className={`${styles.toolbar} ${embedded ? styles.embedded : ''}`}>
      <div className={styles.dateNav}>
        <IconButton icon={ChevronLeft} label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))} />
        {!embedded && (
          <div className={styles.dateText}>
            <p className={styles.dateLabel}>{isThisMonth ? 'This month' : 'Viewing'}</p>
            <p className={styles.dateValue}>{formatMonth(month)}</p>
          </div>
        )}
        <IconButton
          icon={ChevronRight}
          label="Next month"
          onClick={() => onMonthChange(addMonths(month, 1))}
          disabled={isThisMonth}
          className={isThisMonth ? styles.disabled : ''}
        />
        <TextInput
          type="month"
          value={month}
          max={thisMonth}
          onChange={(e) => e.target.value && onMonthChange(e.target.value)}
          className={styles.datePicker}
          aria-label="Pick a month"
        />
        {!embedded && !isThisMonth && (
          <Button variant="soft" size="sm" onClick={() => onMonthChange(thisMonth)}>
            This month
          </Button>
        )}
      </div>

      <div className={styles.filters}>
        {!embedded && (
          <SearchInput
            value={query}
            onChange={onQueryChange}
            placeholder="Search employee"
            className={styles.search}
          />
        )}
        <SelectInput
          value={department}
          onChange={(e) => onDepartmentChange(e.target.value)}
          options={DEPARTMENT_OPTIONS}
          className={styles.select}
          aria-label="Filter by department"
        />
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  )
}

export default AttendanceToolbar
