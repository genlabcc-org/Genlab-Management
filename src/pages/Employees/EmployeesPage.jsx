import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw, Trash2, UserPlus, Users } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { dbErrorMessage } from '../../utils/dbError.js'
import { formatTime12h } from '../../utils/date.js'
import {
  canReachDevice,
  deleteEmployeeFromHikvision,
  loadDeviceConfig,
  pullAllHikvisionData,
  pushSingleEmployeeToHikvision,
  saveDeviceConfig,
} from '../../services/hikvisionService.js'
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
  const {
    employees,
    loading,
    error,
    addEmployee,
    updateEmployee,
    removeEmployee,
    getNextPersonId,
    importAllDeviceData,
    lastLivePunch,
  } = useEmployees()
  const [searchParams, setSearchParams] = useSearchParams()
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [view, setView] = useState('table')
  const [syncingDevice, setSyncingDevice] = useState(false)
  const [autoSyncedOnce, setAutoSyncedOnce] = useState(false)
  const [employeeToRemove, setEmployeeToRemove] = useState(null)
  const [toast, setToast] = useState('')

  const modalOpen = searchParams.get('new') === '1'
  const openModal = () => setSearchParams({ new: '1' })
  const closeModal = useCallback(() => setSearchParams({}), [setSearchParams])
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
  const existingEmails = useMemo(
    () => new Set(employees.map((emp) => (emp.email || '').trim().toLowerCase()).filter(Boolean)),
    [employees],
  )

  useEffect(() => {
    if (!lastLivePunch) return
    setToast(
      `Live ${lastLivePunch.verifyMode} scan: ${lastLivePunch.employeeName} (${lastLivePunch.employeeCode}) at ${formatTime12h(lastLivePunch.time)}.`,
    )
  }, [lastLivePunch])

  const handleAdd = async (data, biometricOptions = {}) => {
    try {
      const assignedPersonId = String(data.devicePersonId || '').trim() || getNextPersonId()
      const holder = employees.find(
        (e) => String(e.devicePersonId || '').trim().toLowerCase() === assignedPersonId.toLowerCase(),
      )
      if (holder) {
        setToast(errorToast(`Person ID ${assignedPersonId} is already used by ${holder.name}. Choose another.`))
        return false
      }
      const employee = await addEmployee({
        ...data,
        devicePersonId: assignedPersonId,
        ...(biometricOptions.syncToDevice
          ? {
              deviceSyncPending: true,
              pendingFaceBase64: biometricOptions.faceBase64 || '',
            }
          : {}),
      })
      closeModal()
      setFilters(INITIAL_FILTERS)

      const deviceConfig = loadDeviceConfig()
      if (biometricOptions.syncToDevice && canReachDevice(deviceConfig)) {
        try {
          const { employeeNo, faceUploaded } = await pushSingleEmployeeToHikvision(
            deviceConfig,
            employee,
            { faceBase64: biometricOptions.faceBase64 },
          )
          await updateEmployee(employee.id, {
            devicePersonId: employeeNo,
            deviceSyncPending: false,
            pendingFaceBase64: '',
            deviceName: employee.name,
          })
          setToast(
            `${employee.name} (${employee.code}) saved in DB & registered on DS-K1T320EFWX as #${employeeNo}${
              faceUploaded ? ' with face photo' : ''
            }.`,
          )
          return true
        } catch (devErr) {
          if (devErr.conflict) {
            await updateEmployee(employee.id, {
              deviceSyncPending: false,
              deviceConflict: { nameOnDevice: devErr.nameOnDevice },
            }).catch(() => {})
            setToast(
              errorToast(
                `${employee.name} was saved, but Person ID ${devErr.employeeNo} already belongs to "${devErr.nameOnDevice}" on the device, so it was not changed. Pick another Person ID on their profile.`,
              ),
            )
            return true
          }
          setToast(
            `${employee.name} (${employee.code}) saved in DB & waiting to be registered on the device.`,
          )
          return true
        }
      }

      setToast(
        `${employee.name} was added as ${employee.code}.${
          biometricOptions.syncToDevice ? ' Waiting to be registered on the device.' : ''
        }`,
      )
      return true
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
      return false
    }
  }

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
      <PageHeader
        title="Employees"
        subtitle="Add, find and manage everyone at GenLab."
        actions={
          <>
            <Button
              variant="surface"
              icon={RefreshCw}
              onClick={() => handleSyncFromTerminal(false)}
              disabled={syncingDevice || loading}
            >
              {syncingDevice ? 'Syncing…' : 'Sync terminal'}
            </Button>
            <Button icon={UserPlus} onClick={openModal}>
              Add employee
            </Button>
          </>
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
