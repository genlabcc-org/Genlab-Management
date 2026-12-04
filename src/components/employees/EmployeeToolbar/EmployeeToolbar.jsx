import { LayoutGrid, List } from 'lucide-react'
import { DEPARTMENTS, EMPLOYEE_STATUSES } from '../../../constants/employees.js'
import { SelectInput } from '../../common/FormField/FormField.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SearchInput from '../../common/SearchInput/SearchInput.jsx'
import styles from './EmployeeToolbar.module.css'

const DEPARTMENT_OPTIONS = [{ value: 'all', label: 'All teams' }, ...DEPARTMENTS]
const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...EMPLOYEE_STATUSES.map((s) => s.value),
]

function EmployeeToolbar({ filters, onChange, view, onViewChange, resultCount, actions }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value })

  return (
    <div className={styles.toolbar}>
      <SearchInput
        value={filters.query}
        onChange={set('query')}
        placeholder="Search by name, email, role or ID"
        className={styles.search}
      />
      <SelectInput
        value={filters.department}
        onChange={(e) => set('department')(e.target.value)}
        options={DEPARTMENT_OPTIONS}
        className={styles.select}
        aria-label="Filter by team"
      />
      <SelectInput
        value={filters.status}
        onChange={(e) => set('status')(e.target.value)}
        options={STATUS_OPTIONS}
        className={styles.select}
        aria-label="Filter by status"
      />
      <span className={styles.count}>{resultCount} shown</span>
      <div className={styles.views}>
        <IconButton
          icon={List}
          label="Table view"
          variant={view === 'table' ? 'primary' : 'surface'}
          onClick={() => onViewChange('table')}
        />
        <IconButton
          icon={LayoutGrid}
          label="Card view"
          variant={view === 'grid' ? 'primary' : 'surface'}
          onClick={() => onViewChange('grid')}
        />
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}

export default EmployeeToolbar
