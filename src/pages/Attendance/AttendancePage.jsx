import { useCallback, useMemo, useState } from 'react'
import { CalendarX2, CheckCheck, Download } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAttendanceByDate } from '../../hooks/useAttendance.js'
import { firestoreMessage } from '../../utils/firestoreError.js'
import { ATTENDED, LATE_AFTER, SHIFT_START, statusMeta } from '../../constants/attendance.js'
import {
  currentTime,
  formatDuration,
  minutesBetween,
  toISODate,
} from '../../utils/date.js'
import { downloadCsv } from '../../utils/csv.js'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import AttendanceToolbar from '../../components/attendance/AttendanceToolbar/AttendanceToolbar.jsx'
import AttendanceSummary from '../../components/attendance/AttendanceSummary/AttendanceSummary.jsx'
import AttendanceTable from '../../components/attendance/AttendanceTable/AttendanceTable.jsx'
import styles from './AttendancePage.module.css'

/** Employees expected at work on a given date. */
const eligibleOn = (employees, date) =>
  employees.filter((emp) => emp.status !== 'Inactive' && (!emp.joinDate || emp.joinDate <= date))

function rateFor(employees, dayRecords = {}) {
  if (!employees.length) return { rate: 0, attended: 0, total: 0 }
  const attended = employees.filter((emp) => ATTENDED.includes(dayRecords[emp.id]?.status)).length
  return { rate: Math.round((attended / employees.length) * 100), attended, total: employees.length }
}

function AttendancePage() {
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    saveAttendance,
    clearAttendance,
    saveAttendanceBatch,
  } = useEmployees()
  const [date, setDate] = useState(toISODate)
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState('all')
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const isToday = date === toISODate()
  const { records, loading: recordsLoading, error: recordsError } = useAttendanceByDate(date)
  const loading = employeesLoading || recordsLoading
  const loadError = employeesError || recordsError

  /** Runs a Firestore write and shows an error toast if it fails. */
  const write = (promise, successMessage) =>
    promise
      .then(() => successMessage && setToast(successMessage))
      .catch((err) => setToast(errorToast(firestoreMessage(err))))

  const updateAttendance = (employeeId, patch) => write(saveAttendance(date, employeeId, patch))
  const eligible = useMemo(() => eligibleOn(employees, date), [employees, date])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return eligible.filter(
      (emp) =>
        (department === 'all' || emp.department === department) &&
        (!q || [emp.name, emp.code, emp.role].some((v) => v.toLowerCase().includes(q))),
    )
  }, [eligible, query, department])

  const counts = useMemo(() => {
    const result = {}
    eligible.forEach((emp) => {
      const status = records[emp.id]?.status
      if (status) result[status] = (result[status] || 0) + 1
    })
    return result
  }, [eligible, records])

  const { rate } = rateFor(eligible, records)

  /* ---------- marking ---------- */

  const handleStatusChange = (employeeId, status) => {
    if (!status) {
      write(clearAttendance(date, employeeId))
      return
    }
    if (status === 'absent' || status === 'leave') {
      updateAttendance(employeeId, { status, checkIn: '', checkOut: '' })
      return
    }
    const existing = records[employeeId]
    updateAttendance(employeeId, {
      status,
      checkIn: existing?.checkIn || (status === 'late' && isToday ? currentTime() : SHIFT_START),
    })
  }

  const handleTimeChange = (employeeId, field, value) => {
    const patch = { [field]: value }
    const status = records[employeeId]?.status
    // Keep present/late in sync with the check-in time.
    if (field === 'checkIn' && value && (status === 'present' || status === 'late')) {
      patch.status = value > LATE_AFTER ? 'late' : 'present'
    }
    updateAttendance(employeeId, patch)
  }

  const handlePunch = (employeeId, field) => {
    const time = currentTime()
    if (field === 'checkIn') {
      updateAttendance(employeeId, {
        checkIn: time,
        status: time > LATE_AFTER ? 'late' : 'present',
      })
    } else {
      updateAttendance(employeeId, { checkOut: time })
    }
  }

  const unmarkedVisible = visible.filter((emp) => !records[emp.id]?.status)

  const markAllPresent = () => {
    const onLeave = unmarkedVisible.filter((emp) => emp.status === 'On leave')
    const toPresent = unmarkedVisible.filter((emp) => emp.status !== 'On leave')

    const entries = [
      ...toPresent.map((emp) => ({
        employeeId: emp.id,
        patch: { status: 'present', checkIn: records[emp.id]?.checkIn || SHIFT_START },
      })),
      // Employees whose profile says "On leave" are marked as leave, not present.
      ...onLeave.map((emp) => ({
        employeeId: emp.id,
        patch: { status: 'leave', checkIn: '', checkOut: '' },
      })),
    ]
    write(
      saveAttendanceBatch(date, entries),
      `Marked ${toPresent.length} present` + (onLeave.length ? ` and ${onLeave.length} on leave.` : '.'),
    )
  }

  const exportCsv = () => {
    downloadCsv(
      `attendance-${date}.csv`,
      ['Employee ID', 'Name', 'Department', 'Role', 'Status', 'Check in', 'Check out', 'Worked'],
      visible.map((emp) => {
        const r = records[emp.id] || {}
        return [
          emp.code,
          emp.name,
          emp.department,
          emp.role,
          statusMeta(r.status)?.label || 'Not marked',
          r.checkIn || '',
          r.checkOut || '',
          formatDuration(minutesBetween(r.checkIn, r.checkOut)),
        ]
      }),
    )
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Attendance"
        subtitle="Mark daily attendance, track check-ins and review the week."
        actions={
          <>
            <Button variant="surface" icon={Download} onClick={exportCsv} disabled={!visible.length}>
              Export CSV
            </Button>
            <Button icon={CheckCheck} onClick={markAllPresent} disabled={loading || !unmarkedVisible.length}>
              Mark all present
            </Button>
          </>
        }
      />

      <AttendanceToolbar
        date={date}
        onDateChange={setDate}
        query={query}
        onQueryChange={setQuery}
        department={department}
        onDepartmentChange={setDepartment}
      />

      <AttendanceSummary counts={counts} total={eligible.length} rate={rate} />

      {loading || loadError ? (
        <DataStatus loading={loading} error={loadError} rows={5} label="Loading attendance" />
      ) : visible.length ? (
        <AttendanceTable
          employees={visible}
          records={records}
          isToday={isToday}
          onStatusChange={handleStatusChange}
          onTimeChange={handleTimeChange}
          onPunch={handlePunch}
        />
      ) : (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={CalendarX2}
            title={employees.length ? 'No employees to show' : 'No employees yet'}
            description={
              employees.length
                ? 'Nobody matches this search or department for the selected day.'
                : 'Add employees first, then mark their attendance here.'
            }
          />
        </div>
      )}

      <p className={styles.legend}>
        <strong>P</strong> Present · <strong>L</strong> Late (after {LATE_AFTER}) · <strong>H</strong> Half
        day · <strong>LV</strong> On leave · <strong>A</strong> Absent — click a selected status again to clear it.
      </p>

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default AttendancePage
