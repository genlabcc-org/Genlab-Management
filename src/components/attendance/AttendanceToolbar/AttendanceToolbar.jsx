import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DEPARTMENTS } from '../../../constants/employees.js'
import { addDays, formatLongDate, toISODate } from '../../../utils/date.js'
import Button from '../../common/Button/Button.jsx'
import { SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SearchInput from '../../common/SearchInput/SearchInput.jsx'
import styles from './AttendanceToolbar.module.css'

const DEPARTMENT_OPTIONS = [{ value: 'all', label: 'All departments' }, ...DEPARTMENTS]

function AttendanceToolbar({ date, onDateChange, query, onQueryChange, department, onDepartmentChange }) {
  const today = toISODate()
  const isToday = date === today

  return (
    <div className={styles.toolbar}>
      <div className={styles.dateNav}>
        <IconButton icon={ChevronLeft} label="Previous day" onClick={() => onDateChange(addDays(date, -1))} />
        <div className={styles.dateText}>
          <p className={styles.dateLabel}>{isToday ? 'Today' : 'Viewing'}</p>
          <p className={styles.dateValue}>{formatLongDate(date)}</p>
        </div>
        <IconButton
          icon={ChevronRight}
          label="Next day"
          onClick={() => onDateChange(addDays(date, 1))}
          disabled={isToday}
          className={isToday ? styles.disabled : ''}
        />
        <TextInput
          type="date"
          value={date}
          max={today}
          onChange={(e) => e.target.value && onDateChange(e.target.value)}
          className={styles.datePicker}
          aria-label="Pick a date"
        />
        {!isToday && (
          <Button variant="soft" size="sm" onClick={() => onDateChange(today)}>
            Today
          </Button>
        )}
      </div>

      <div className={styles.filters}>
        <SearchInput
          value={query}
          onChange={onQueryChange}
          placeholder="Search employee"
          className={styles.search}
        />
        <SelectInput
          value={department}
          onChange={(e) => onDepartmentChange(e.target.value)}
          options={DEPARTMENT_OPTIONS}
          className={styles.select}
          aria-label="Filter by department"
        />
      </div>
    </div>
  )
}

export default AttendanceToolbar
