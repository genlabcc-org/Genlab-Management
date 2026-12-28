import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutGrid, List, Trash2, UserPlus, Users } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useOrganizationTabs } from '../../hooks/useOrganizationTabs.js'
import { DEPARTMENTS, EMPLOYEE_STATUSES } from '../../constants/employees.js'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import OrganizationTabs from '../../components/common/OrganizationTabs/OrganizationTabs.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { dbErrorMessage } from '../../utils/dbError.js'
import { deleteEmployeeFromHikvision } from '../../services/hikvisionService.js'
import EmployeeStats from '../../components/employees/EmployeeStats/EmployeeStats.jsx'
import EmployeeTable from '../../components/employees/EmployeeTable/EmployeeTable.jsx'
import EmployeeGrid from '../../components/employees/EmployeeGrid/EmployeeGrid.jsx'
import styles from './EmployeesPage.module.css'

const INITIAL_FILTERS = { query: '', department: 'all', status: 'all' }
const TEAM_OPTIONS = [{ value: 'all', label: 'All teams' }, ...DEPARTMENTS]
const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...EMPLOYEE_STATUSES.map((s) => s.value),
]

function matches(emp, { query, department, status }) {
  if (department !== 'all' && emp.department !== department) return false
  if (status !== 'all' && emp.status !== status) return false
  if (!query.trim()) return true
  const q = query.trim().toLowerCase()
  return [emp.name, emp.email, emp.role, emp.code].some((v) => v?.toLowerCase().includes(q))
}

function EmployeesPage() {
  const {
    employees,
    loading,
    error,
    removeEmployee,
  } = useEmployees()
  const navigate = useNavigate()
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [orgFilter, setOrgFilter] = useState('all')
  const [view, setView] = useState('table')
  const [employeeToRemove, setEmployeeToRemove] = useState(null)
  const [toast, setToast] = useState('')

  const openOnboarding = () => navigate('/onboarding/employee')
  const clearToast = useCallback(() => setToast(''), [])

  const { organizationTabs, matchesOrg } = useOrganizationTabs(employees)
  const orgEmployees = useMemo(
    () => employees.filter((emp) => matchesOrg(emp, orgFilter)),
    [employees, matchesOrg, orgFilter],
  )
  const filtered = useMemo(
    () => orgEmployees.filter((emp) => matches(emp, filters)),
    [orgEmployees, filters],
  )

  const handleRemove = (emp) => setEmployeeToRemove(emp)

  const confirmRemoveEmployee = async () => {
    const emp = employeeToRemove
    if (!emp) return
    try {
      await removeEmployee(emp.id)
      try {
        const res = await deleteEmployeeFromHikvision(emp)
        setToast(
          res?.result?.skipped
            ? `${emp.name} was removed from DB (not found on biometric device).`
            : `${emp.name} was removed from DB & biometric device.`,
        )
      } catch (devErr) {
        setToast(
          errorToast(`${emp.name} was removed from DB, but device delete failed: ${devErr.message}`),
        )
      }
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const hasFilters = filters.query || filters.department !== 'all' || filters.status !== 'all'

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={filters.query}
          onChange={(query) => setFilters((prev) => ({ ...prev, query }))}
          placeholder="Search name, email, role or ID"
          label="Search employees"
          width={240}
        />
      </TopbarActions>

      <TopbarActions slot="actions">
        <Button
          size="sm"
          icon={UserPlus}
          onClick={openOnboarding}
          aria-label="Add employee"
          data-mobile-icon=""
        >
          <span>Add employee</span>
        </Button>
      </TopbarActions>

      <OrganizationTabs tabs={organizationTabs} value={orgFilter} onChange={setOrgFilter} />

      <EmployeeStats employees={orgEmployees} />

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={5} label="Loading employees" />
      ) : employees.length === 0 ? (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={Users}
            title="No employees yet"
            description="Add your first team member to get started."
            action={
              <Button icon={UserPlus} onClick={openOnboarding}>
                Add employee
              </Button>
            }
          />
        </div>
      ) : view === 'table' ? (
        <div className={styles.tableCard}>
          <div className={styles.tableCardHead}>
            <div className={styles.headActions}>
              {hasFilters && (
                <button
                  type="button"
                  className={styles.clearFiltersBtn}
                  onClick={() => setFilters(INITIAL_FILTERS)}
                >
                  Clear filters
                </button>
              )}
              <div className={styles.viewToggle}>
                <IconButton
                  icon={List}
                  label="Table view"
                  variant={view === 'table' ? 'primary' : 'surface'}
                  onClick={() => setView('table')}
                />
                <IconButton
                  icon={LayoutGrid}
                  label="Card view"
                  variant={view === 'grid' ? 'primary' : 'surface'}
                  onClick={() => setView('grid')}
                />
              </div>
            </div>
          </div>

          <EmployeeTable
            employees={filtered}
            onRemove={handleRemove}
            departmentFilter={filters.department}
            onDepartmentChange={(department) => setFilters((prev) => ({ ...prev, department }))}
            teamOptions={TEAM_OPTIONS}
            statusFilter={filters.status}
            onStatusChange={(status) => setFilters((prev) => ({ ...prev, status }))}
            statusOptions={STATUS_OPTIONS}
            embedded
          />
        </div>
      ) : (
        <div className={styles.gridSection}>
          <div className={styles.gridHeader}>
            <div className={styles.headActions}>
              <SelectInput
                value={filters.department}
                onChange={(e) => setFilters((prev) => ({ ...prev, department: e.target.value }))}
                options={TEAM_OPTIONS}
                triggerLabel={filters.department === 'all' ? 'Team' : undefined}
                className={styles.gridFilterSelect}
                aria-label="Filter by team"
              />
              <SelectInput
                value={filters.status}
                onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
                options={STATUS_OPTIONS}
                triggerLabel={filters.status === 'all' ? 'Status' : undefined}
                className={styles.gridFilterSelect}
                aria-label="Filter by status"
              />
              {hasFilters && (
                <button
                  type="button"
                  className={styles.clearFiltersBtn}
                  onClick={() => setFilters(INITIAL_FILTERS)}
                >
                  Clear filters
                </button>
              )}
              <div className={styles.viewToggle}>
                <IconButton
                  icon={List}
                  label="Table view"
                  variant={view === 'table' ? 'primary' : 'surface'}
                  onClick={() => setView('table')}
                />
                <IconButton
                  icon={LayoutGrid}
                  label="Card view"
                  variant={view === 'grid' ? 'primary' : 'surface'}
                  onClick={() => setView('grid')}
                />
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className={styles.emptyWrap}>
              <EmptyState
                icon={Users}
                title="No employees match your filters"
                description="Try a different search term or clear the filters."
                action={
                  <Button variant="soft" onClick={() => setFilters(INITIAL_FILTERS)}>
                    Clear filters
                  </Button>
                }
              />
            </div>
          ) : (
            <EmployeeGrid employees={filtered} onRemove={handleRemove} />
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(employeeToRemove)}
        onClose={() => setEmployeeToRemove(null)}
        onConfirm={confirmRemoveEmployee}
        title="Delete employee"
        message={
          employeeToRemove
            ? `Delete ${employeeToRemove.name} (${employeeToRemove.code}) along with all their attendance logs, leave requests, and biometric device record? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete employee"
        variant="danger"
        icon={Trash2}
      />
      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeesPage
