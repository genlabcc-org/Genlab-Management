import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutGrid, List, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { DEPARTMENTS, EMPLOYEE_STATUSES } from '../../constants/employees.js'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { dbErrorMessage } from '../../utils/dbError.js'
import { formatTime12h } from '../../utils/date.js'
import {
  canReachDevice,
  deleteEmployeeFromHikvision,
  loadDeviceConfig,
  pullAllHikvisionData,
  saveDeviceConfig,
} from '../../services/hikvisionService.js'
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
    importAllDeviceData,
    lastLivePunch,
  } = useEmployees()
  const navigate = useNavigate()
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [view, setView] = useState('table')
  const [syncingDevice, setSyncingDevice] = useState(false)
  const [autoSyncedOnce, setAutoSyncedOnce] = useState(false)
  const [employeeToRemove, setEmployeeToRemove] = useState(null)
  const [toast, setToast] = useState('')

  const openOnboarding = () => navigate('/onboarding/employee')
  const clearToast = useCallback(() => setToast(''), [])

  const handleSyncFromTerminal = useCallback(
    async (silent = false) => {
      const cfg = loadDeviceConfig()
      if (!canReachDevice(cfg)) {
        if (!silent) {
          setToast(
            errorToast(
              'Configure your Hikvision terminal in Attendance → Biometric device first.',
            ),
          )
        }
        return
      }
      setSyncingDevice(true)
      try {
        const dump = await pullAllHikvisionData(cfg)
        const summary = await importAllDeviceData({
          users: dump.users,
          punches: dump.punches,
        })
        saveDeviceConfig({
          ...cfg,
          deviceInfo: dump.deviceInfo || cfg.deviceInfo,
          lastSyncAt: new Date().toISOString(),
        })
        if (!silent || summary.importedEmployees > 0) {
          setToast(
            `Synced ${dump.users.length} device employee${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) & ${summary.matchedPunches} attendance punch${summary.matchedPunches === 1 ? '' : 'es'}.`,
          )
        }
      } catch {
        if (!silent) {
          setToast(
            'Showing all employees from Firebase DB. (Terminal is on the office network — any changes made outside are saved in DB and auto-synced to the device.)',
          )
        }
      }
      setSyncingDevice(false)
    },
    [importAllDeviceData],
  )

  useEffect(() => {
    if (autoSyncedOnce || loading) return
    setAutoSyncedOnce(true)
    handleSyncFromTerminal(true)
  }, [autoSyncedOnce, loading, handleSyncFromTerminal])

  const filtered = useMemo(() => employees.filter((emp) => matches(emp, filters)), [employees, filters])

  useEffect(() => {
    if (!lastLivePunch) return
    setToast(
      `Live ${lastLivePunch.verifyMode} scan: ${lastLivePunch.employeeName} (${lastLivePunch.employeeCode}) at ${formatTime12h(lastLivePunch.time)}.`,
    )
  }, [lastLivePunch])

  const handleRemove = (emp) => setEmployeeToRemove(emp)

  const confirmRemoveEmployee = async () => {
    const emp = employeeToRemove
    if (!emp) return
    try {
      await removeEmployee(emp.id)
      const deviceConfig = loadDeviceConfig()
      if (canReachDevice(deviceConfig)) {
        try {
          const res = await deleteEmployeeFromHikvision(deviceConfig, emp)
          if (res?.result?.skipped) {
            setToast(`${emp.name} was removed from DB (not found on biometric device).`)
          } else {
            setToast(`${emp.name} was removed from DB & biometric device.`)
          }
          return
        } catch (devErr) {
          setToast(
            errorToast(
              `${emp.name} was removed from DB, but device delete failed: ${devErr.message}`,
            ),
          )
          return
        }
      }
      setToast(`${emp.name} was removed.`)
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
          variant="soft"
          size="sm"
          icon={RefreshCw}
          onClick={() => handleSyncFromTerminal(false)}
          disabled={syncingDevice || loading}
        >
          {syncingDevice ? 'Syncing…' : 'Sync terminal'}
        </Button>
        <Button size="sm" icon={UserPlus} onClick={openOnboarding}>
          Add employee
        </Button>
      </TopbarActions>

      <EmployeeStats employees={employees} />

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
