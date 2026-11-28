import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { UserPlus, Users } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { firestoreMessage } from '../../utils/firestoreError.js'
import EmployeeStats from '../../components/employees/EmployeeStats/EmployeeStats.jsx'
import EmployeeToolbar from '../../components/employees/EmployeeToolbar/EmployeeToolbar.jsx'
import EmployeeTable from '../../components/employees/EmployeeTable/EmployeeTable.jsx'
import EmployeeGrid from '../../components/employees/EmployeeGrid/EmployeeGrid.jsx'
import AddEmployeeModal from '../../components/employees/AddEmployeeModal/AddEmployeeModal.jsx'
import styles from './EmployeesPage.module.css'

const INITIAL_FILTERS = { query: '', department: 'all', status: 'all' }

function matches(emp, { query, department, status }) {
  if (department !== 'all' && emp.department !== department) return false
  if (status !== 'all' && emp.status !== status) return false
  if (!query.trim()) return true
  const q = query.trim().toLowerCase()
  return [emp.name, emp.email, emp.role, emp.code].some((v) => v?.toLowerCase().includes(q))
}

function EmployeesPage() {
  const { employees, loading, error, addEmployee, removeEmployee } = useEmployees()
  const [searchParams, setSearchParams] = useSearchParams()
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [view, setView] = useState('table')
  const [toast, setToast] = useState('')

  const modalOpen = searchParams.get('new') === '1'
  const openModal = () => setSearchParams({ new: '1' })
  const closeModal = useCallback(() => setSearchParams({}), [setSearchParams])
  const clearToast = useCallback(() => setToast(''), [])

  const filtered = useMemo(() => employees.filter((emp) => matches(emp, filters)), [employees, filters])
  const existingEmails = useMemo(
    () => new Set(employees.map((emp) => emp.email.toLowerCase())),
    [employees],
  )

  const handleAdd = async (data) => {
    try {
      const employee = await addEmployee(data)
      closeModal()
      setFilters(INITIAL_FILTERS)
      setToast(`${employee.name} was added as ${employee.code}.`)
      return true
    } catch (err) {
      setToast(errorToast(firestoreMessage(err)))
      return false
    }
  }

  const handleRemove = async (emp) => {
    if (!window.confirm(`Remove ${emp.name} (${emp.code}) from employees?`)) return
    try {
      await removeEmployee(emp.id)
      setToast(`${emp.name} was removed.`)
    } catch (err) {
      setToast(errorToast(firestoreMessage(err)))
    }
  }

  const hasFilters = filters.query || filters.department !== 'all' || filters.status !== 'all'

  return (
    <div className={styles.page}>
      <PageHeader
        title="Employees"
        subtitle="Add, find and manage everyone at GenLab."
        actions={
          <Button icon={UserPlus} onClick={openModal}>
            Add employee
          </Button>
        }
      />

      <EmployeeStats employees={employees} />

      <EmployeeToolbar
        filters={filters}
        onChange={setFilters}
        view={view}
        onViewChange={setView}
        resultCount={filtered.length}
      />

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={5} label="Loading employees" />
      ) : filtered.length === 0 ? (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={Users}
            title={hasFilters ? 'No employees match your filters' : 'No employees yet'}
            description={
              hasFilters
                ? 'Try a different search term or clear the filters.'
                : 'Add your first team member to get started.'
            }
            action={
              hasFilters ? (
                <Button variant="soft" onClick={() => setFilters(INITIAL_FILTERS)}>
                  Clear filters
                </Button>
              ) : (
                <Button icon={UserPlus} onClick={openModal}>
                  Add employee
                </Button>
              )
            }
          />
        </div>
      ) : view === 'table' ? (
        <EmployeeTable employees={filtered} onRemove={handleRemove} />
      ) : (
        <EmployeeGrid employees={filtered} onRemove={handleRemove} />
      )}

      <AddEmployeeModal
        open={modalOpen}
        onClose={closeModal}
        onSubmit={handleAdd}
        existingEmails={existingEmails}
      />
      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeesPage
