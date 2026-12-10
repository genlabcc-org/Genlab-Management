import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Hash,
  History,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Trash2,
  TrendingUp,
  UserCheck,
  UserMinus,
  UserX,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import {
  canReachDevice,
  deleteEmployeeFromHikvision,
  getEmployeePersonId,
  loadDeviceConfig,
  pullEmployeeHistoryFromHikvision,
  pushSingleEmployeeToHikvision,
} from '../../services/hikvisionService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { EMPLOYMENT_TYPES, statusTone } from '../../constants/employees.js'
import { ATTENDANCE_STATUSES, ATTENDED, statusMeta } from '../../constants/attendance.js'
import {
  buildEmploymentTransition,
  getEmploymentHistory,
  revertLastEmploymentTransition,
  suggestedNextEmploymentType,
} from '../../utils/employmentHistory.js'
import {
  formatDate,
  formatDuration,
  formatTime12h,
  fromISODate,
  minutesBetween,
  toISODate,
} from '../../utils/date.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import {
  FormField,
  SelectInput,
  TextInput,
  TextareaInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import SectionHeader from '../../components/common/SectionHeader/SectionHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import styles from './EmployeeDetailPage.module.css'

function addClampedMonths(base, monthCount) {
  const total = base.getMonth() + monthCount
  const year = base.getFullYear() + Math.floor(total / 12)
  const month = ((total % 12) + 12) % 12
  const maxDay = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(base.getDate(), maxDay))
}

function formatExperience(joinDate, endDate = '') {
  if (!joinDate) return '—'
  const start = fromISODate(joinDate)
  if (Number.isNaN(start.getTime())) return '—'

  const endRef = endDate ? fromISODate(endDate) : new Date()
  const endDay = new Date(endRef.getFullYear(), endRef.getMonth(), endRef.getDate())
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const diffDays = Math.round((endDay - startDay) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return 'Starts soon'
  if (diffDays === 0) return '0 days (Today)'

  let totalMonths =
    (endDay.getFullYear() - startDay.getFullYear()) * 12 +
    (endDay.getMonth() - startDay.getMonth())

  let anchor = addClampedMonths(startDay, totalMonths)
  if (anchor > endDay) {
    totalMonths -= 1
    anchor = addClampedMonths(startDay, totalMonths)
  }

  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  const days = Math.round((endDay - anchor) / (1000 * 60 * 60 * 24))

  const parts = []
  if (years > 0) parts.push(`${years} yr${years === 1 ? '' : 's'}`)
  if (months > 0) parts.push(`${months} mo${months === 1 ? '' : 's'}`)
  if (days > 0 || parts.length === 0) parts.push(`${days} day${days === 1 ? '' : 's'}`)
  return parts.join(' ')
}

function EmployeeDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout, isEmployeeRole } = useAuth()
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    updateEmployee,
    removeEmployee,
    ingestDevicePunches,
  } = useEmployees()
  const { records: attendanceRecords, loading: historyLoading } = useEmployeeAttendance(id)

  const stateEmployee = location.state?.employee?.id === id ? location.state.employee : null
  const employee = useMemo(
    () => employees.find((emp) => emp.id === id) || stateEmployee,
    [employees, id, stateEmployee],
  )

  // Restrict employee accounts to viewing only their own profile page.
  useEffect(() => {
    if (!isEmployeeRole || employeesLoading || !employee) return
    const userEmail = String(user?.email || '').trim().toLowerCase()
    const empEmails = [employee.email, employee.personalEmail]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter(Boolean)
    if (!userEmail || !empEmails.includes(userEmail)) {
      navigate('/employee-dashboard', { replace: true })
    }
  }, [isEmployeeRole, employeesLoading, employee, user?.email, navigate])

  const [confirmState, setConfirmState] = useState(null)
  const [syncingTerminal, setSyncingTerminal] = useState(false)
  const [syncingHistory, setSyncingHistory] = useState(false)
  const [autoSyncedForId, setAutoSyncedForId] = useState(null)
  const [activeTab, setActiveTab] = useState('attendance')
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [selectedCalDate, setSelectedCalDate] = useState(() => toISODate())
  const [toast, setToast] = useState(() => location.state?.toast || '')
  const clearToast = useCallback(() => setToast(''), [])
  const [transitionOpen, setTransitionOpen] = useState(false)
  const [transitionForm, setTransitionForm] = useState({
    nextType: '',
    effectiveDate: '',
    role: '',
    salary: '',
    note: '',
  })
  const [transitionError, setTransitionError] = useState('')
  const [savingTransition, setSavingTransition] = useState(false)

  const employmentStages = useMemo(() => getEmploymentHistory(employee), [employee])
  const reversedStages = useMemo(() => [...employmentStages].reverse(), [employmentStages])

  const today = toISODate()

  const handleSyncEmployeeHistory = useCallback(
    async (silent = false) => {
      if (!employee) return
      const cfg = loadDeviceConfig()
      if (!canReachDevice(cfg)) {
        if (!silent) {
          setToast(
            errorToast(
              'Configure your Hikvision terminal password in Attendance → Biometric device first.',
            ),
          )
        }
        return
      }
      setSyncingHistory(true)
      try {
        const punches = await pullEmployeeHistoryFromHikvision(cfg, employee)
        if (punches.length > 0) {
          const tagged = punches.map((p) => ({ ...p, employeeId: employee.id }))
          const { updatedRecords } = await ingestDevicePunches(tagged)
          if (!silent) {
            setToast(
              `Synced ${punches.length} punch${punches.length === 1 ? '' : 'es'} (${updatedRecords} day${updatedRecords === 1 ? '' : 's'}) from DS-K1T320EFWX.`,
            )
          }
        } else if (!silent) {
          setToast(`No attendance punches found on DS-K1T320EFWX for ${employee.name} (#${getEmployeePersonId(employee)}).`)
        }
      } catch {
        if (!silent) {
          setToast('Showing saved attendance log from Firebase DB.')
        }
      }
      setSyncingHistory(false)
    },
    [employee, ingestDevicePunches],
  )

  useEffect(() => {
    if (!employee || historyLoading || autoSyncedForId === employee.id) return
    if (!canReachDevice(loadDeviceConfig())) return
    setAutoSyncedForId(employee.id)
    handleSyncEmployeeHistory(true)
  }, [employee, historyLoading, autoSyncedForId, handleSyncEmployeeHistory])

  const history = useMemo(() => {
    if (!employee) return []
    // Records arrive from Firestore already sorted newest first.
    return attendanceRecords
      .filter((record) => record.status)
      .map((record) => ({
        date: record.date,
        status: record.status,
        verifyMode: record.verifyMode || '',
        checkIn: record.checkIn || '',
        checkOut: record.checkOut || '',
        minutes: minutesBetween(record.checkIn, record.checkOut),
      }))
  }, [attendanceRecords, employee])

  const historyByDate = useMemo(() => {
    const map = new Map()
    history.forEach((row) => map.set(row.date, row))
    return map
  }, [history])

  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth
    const firstDay = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDay; i += 1) cells.push(null)
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      cells.push({ day, iso, record: historyByDate.get(iso) || null })
    }
    return cells
  }, [calendarMonth, historyByDate])

  const calendarTitle = useMemo(
    () =>
      new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      }),
    [calendarMonth],
  )

  const shiftMonth = (delta) => {
    setCalendarMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const jumpToToday = () => {
    const now = new Date()
    setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() })
    setSelectedCalDate(today)
  }

  const selectedCalRecord = historyByDate.get(selectedCalDate) || null

  const attendanceStats = useMemo(() => {
    const total = history.length
    const attendedCount = history.filter((r) => ATTENDED.includes(r.status)).length
    const presentCount = history.filter((r) => r.status === 'present').length
    const lateCount = history.filter((r) => r.status === 'late').length
    const leaveOrAbsent = history.filter((r) => r.status === 'leave' || r.status === 'absent').length
    const rate = total ? Math.round((attendedCount / total) * 100) : 0

    const durations = history.map((r) => r.minutes).filter((m) => m != null)
    const avgMinutes = durations.length
      ? Math.round(durations.reduce((acc, m) => acc + m, 0) / durations.length)
      : null

    return {
      total,
      rate,
      presentCount,
      lateCount,
      leaveOrAbsent,
      avgDuration: formatDuration(avgMinutes),
    }
  }, [history])

  if (employeesLoading || employeesError) {
    return (
      <div className={styles.page}>
        <DataStatus loading={employeesLoading} error={employeesError} rows={4} label="Loading employee" />
      </div>
    )
  }

  if (!employee) {
    return (
      <div className={styles.page}>
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={UserX}
            title="Employee not found"
            description="This employee may have been removed or the link is invalid."
            action={
              <Button icon={ArrowLeft} onClick={() => navigate('/employees')}>
                Back to employees
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  const openEdit = () => navigate(`/employees/${employee.id}/edit`)

  const showError = (err) => setToast(errorToast(dbErrorMessage(err)))

  const canChangeEmploymentType = !isEmployeeRole && employee.status !== 'Inactive'

  const openTransitionModal = () => {
    const suggested = suggestedNextEmploymentType(employee.type)
    setTransitionForm({
      nextType: suggested && suggested !== employee.type ? suggested : '',
      effectiveDate: today,
      role: employee.role || '',
      salary: employee.salary != null && employee.salary !== '' ? String(employee.salary) : '',
      note: '',
    })
    setTransitionError('')
    setTransitionOpen(true)
  }

  const closeTransitionModal = () => {
    if (savingTransition) return
    setTransitionOpen(false)
    setTransitionError('')
  }

  const handleTransitionFieldChange = (e) => {
    const { name, value } = e.target
    setTransitionForm((prev) => ({ ...prev, [name]: value }))
    setTransitionError('')
  }

  const handleTransitionSubmit = async (e) => {
    e.preventDefault()
    if (savingTransition) return

    const nextType = transitionForm.nextType.trim()
    if (!nextType) {
      setTransitionError('Select the new employment type.')
      return
    }
    if (nextType === employee.type) {
      setTransitionError(`${employee.name} is already marked as ${nextType}.`)
      return
    }
    if (!transitionForm.effectiveDate) {
      setTransitionError('Select the effective date for this change.')
      return
    }
    const latestStage = employmentStages[employmentStages.length - 1]
    if (latestStage?.startDate && transitionForm.effectiveDate < latestStage.startDate) {
      setTransitionError(
        `Effective date cannot be earlier than the current stage start date (${formatDate(latestStage.startDate)}).`,
      )
      return
    }
    if (
      transitionForm.salary !== '' &&
      (Number.isNaN(Number(transitionForm.salary)) || Number(transitionForm.salary) < 0)
    ) {
      setTransitionError('Enter a valid amount.')
      return
    }

    setSavingTransition(true)
    try {
      const prevType = employee.type || 'Full-time'
      const patch = buildEmploymentTransition(employee, {
        nextType,
        effectiveDate: transitionForm.effectiveDate,
        role: transitionForm.role.trim() || employee.role || '',
        salary: transitionForm.salary !== '' ? Number(transitionForm.salary) : '',
        note: transitionForm.note.trim(),
      })
      await updateEmployee(employee.id, patch)
      setTransitionOpen(false)
      setToast(`${employee.name} updated from ${prevType} to ${nextType}.`)
    } catch (err) {
      setTransitionError(dbErrorMessage(err))
    }
    setSavingTransition(false)
  }

  const handleRevertLastTransition = () => {
    const patch = revertLastEmploymentTransition(employee)
    if (!patch) return
    const previousType = patch.type
    setConfirmState({
      title: 'Undo last employment change',
      message: `Revert ${employee.name} back to ${previousType} and remove the latest history entry?`,
      confirmLabel: `Revert to ${previousType}`,
      variant: 'danger',
      icon: RotateCcw,
      onConfirm: async () => {
        try {
          await updateEmployee(employee.id, patch)
          setToast(`Reverted ${employee.name} back to ${previousType}.`)
        } catch (err) {
          showError(err)
        }
      },
    })
  }

  const handleRemove = () => {
    setConfirmState({
      title: 'Delete employee',
      message: `Delete ${employee.name} (${employee.code}) along with all their attendance logs, leave requests, and biometric device record? This cannot be undone.`,
      confirmLabel: 'Delete employee',
      variant: 'danger',
      icon: Trash2,
      onConfirm: async () => {
        try {
          await removeEmployee(employee.id)
          const cfg = loadDeviceConfig()
          if (canReachDevice(cfg)) {
            await deleteEmployeeFromHikvision(cfg, employee).catch(() => {})
          }
          navigate('/employees')
        } catch (err) {
          showError(err)
        }
      },
    })
  }

  const linkedId = String(employee.devicePersonId || '').trim().toLowerCase()
  const duplicateHolder = linkedId
    ? employees.find(
        (e) => e.id !== employee.id && String(e.devicePersonId || '').trim().toLowerCase() === linkedId,
      )
    : null

  /** Conflict fix 1: this employee is not that device person — remove the link. */
  const handleUnlinkDevice = async () => {
    try {
      await updateEmployee(employee.id, {
        devicePersonId: '',
        deviceName: '',
        deviceConflict: null,
        deviceSyncPending: false,
      })
      setToast(`${employee.name} is no longer linked to device Person ID #${getEmployeePersonId(employee)}.`)
    } catch (err) {
      showError(err)
    }
  }

  /** Conflict fix 2: the user confirmed the device record should get this employee's name. */
  const handleOverwriteDeviceName = () => {
    const onDevice = employee.deviceConflict?.nameOnDevice
    setConfirmState({
      title: 'Rename on device',
      message: `Rename device Person ID #${getEmployeePersonId(employee)} from "${onDevice}" to "${employee.name}"? Only do this if they are the same person.`,
      confirmLabel: 'Rename on device',
      variant: 'danger',
      onConfirm: async () => {
        const cfg = loadDeviceConfig()
        if (!canReachDevice(cfg)) {
          setToast(errorToast('The device cannot be reached from here right now.'))
          return
        }
        setSyncingTerminal(true)
        try {
          await pushSingleEmployeeToHikvision(cfg, employee, { force: true })
          await updateEmployee(employee.id, {
            deviceName: employee.name,
            deviceConflict: null,
            deviceSyncPending: false,
          })
          setToast(`Device Person ID #${getEmployeePersonId(employee)} is now "${employee.name}".`)
        } catch (err) {
          setToast(errorToast(err.message || 'Could not update the device.'))
        }
        setSyncingTerminal(false)
      },
    })
  }

  /** Conflict fix 3: the device name is the right one — use it in the app. */
  const handleUseDeviceName = () => {
    const onDevice = employee.deviceConflict?.nameOnDevice
    if (!onDevice) return
    setConfirmState({
      title: 'Use device name',
      message: `Rename this employee from "${employee.name}" to "${onDevice}"?`,
      confirmLabel: 'Rename',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updateEmployee(employee.id, { name: onDevice, deviceName: onDevice, deviceConflict: null })
          setToast(`Renamed to "${onDevice}" to match the device.`)
        } catch (err) {
          showError(err)
        }
      },
    })
  }

  const handlePushToTerminal = async () => {
    const cfg = loadDeviceConfig()
    if (!canReachDevice(cfg)) {
      setToast(errorToast('Configure your Hikvision terminal password in Attendance → Biometric device first.'))
      return
    }
    setSyncingTerminal(true)
    try {
      const { employeeNo, accessLevelError } = await pushSingleEmployeeToHikvision(cfg, employee)
      await updateEmployee(employee.id, {
        deviceSyncPending: false,
        deviceName: employee.name,
        deviceConflict: null,
      })
      setToast(
        accessLevelError
          ? `${employee.name} (#${employeeNo}) is saved in Hik-Connect, but could not be added to the door access level: ${accessLevelError}`
          : `Registered ${employee.name} on DS-K1T320EFWX terminal as Person ID #${employeeNo}.`,
      )
    } catch (err) {
      if (err.conflict) {
        await updateEmployee(employee.id, { deviceConflict: { nameOnDevice: err.nameOnDevice } }).catch(
          () => {},
        )
      }
      setToast(errorToast(err.message || 'Failed to push employee to terminal.'))
    }
    setSyncingTerminal(false)
  }

  const infoItems = [
    { icon: Hash, label: 'Employee ID', value: employee.code },
    ...(employee.organization
      ? [
          {
            icon: Building2,
            label: 'Organization',
            value: employee.organization,
          },
        ]
      : []),
    {
      icon: ScanFace,
      label: 'Biometric Person ID',
      value: getEmployeePersonId(employee)
        ? `#${getEmployeePersonId(employee)} (DS-K1T320EFWX)`
        : 'Not linked to the device',
    },
    {
      icon: Mail,
      label: 'Org. email',
      value: employee.email || 'Not provided',
      href: employee.email ? `mailto:${employee.email}` : undefined,
    },
    ...(employee.personalEmail
      ? [
          {
            icon: Mail,
            label: 'Personal email',
            value: employee.personalEmail,
            href: `mailto:${employee.personalEmail}`,
          },
        ]
      : []),
    {
      icon: Phone,
      label: 'Contact number',
      value: employee.phone || 'Not provided',
      href: employee.phone ? `tel:${employee.phone}` : undefined,
    },
    { icon: Building2, label: 'Team', value: employee.department },
    { icon: Briefcase, label: 'Designation', value: employee.role },
    ...(employee.reportingTo
      ? [{ icon: UserCheck, label: 'Reporting to', value: employee.reportingTo }]
      : []),
    ...(employee.shiftTiming
      ? [{ icon: Clock, label: 'Shift timing', value: employee.shiftTiming }]
      : []),
    {
      icon: Users,
      label: 'Employment type',
      value: employee.type,
      action: canChangeEmploymentType ? (
        <button
          type="button"
          className={styles.inlineActionBtn}
          onClick={openTransitionModal}
        >
          Change
        </button>
      ) : null,
    },
    { icon: MapPin, label: 'Work location', value: employee.location },
    ...(employee.dob ? [{ icon: CalendarDays, label: 'DOB', value: formatDate(employee.dob) }] : []),
    {
      icon: CalendarDays,
      label: 'Joined date',
      value: formatDate(employee.joinDate),
    },
    {
      icon: Briefcase,
      label: 'Experience',
      value: formatExperience(
        employee.joinDate,
        employee.status === 'Inactive' ? employee.lastWorkingDay : '',
      ),
    },
    ...(employee.status === 'Inactive' && employee.lastWorkingDay
      ? [
          {
            icon: CalendarDays,
            label: 'Last working day',
            value: formatDate(employee.lastWorkingDay),
          },
        ]
      : []),
    ...(employee.status === 'Inactive' && (employee.noticePeriodFrom || employee.noticePeriodTo)
      ? [
          {
            icon: CalendarDays,
            label: 'Notice period',
            value: [
              employee.noticePeriodFrom ? formatDate(employee.noticePeriodFrom) : '',
              employee.noticePeriodTo ? formatDate(employee.noticePeriodTo) : '',
            ]
              .filter(Boolean)
              .join(' – '),
          },
        ]
      : []),
    ...(employee.status === 'Inactive' && employee.exitType
      ? [
          {
            icon: UserMinus,
            label: 'Exit reason',
            value: employee.exitType,
          },
        ]
      : []),
  ]

  const kpis = [
    {
      id: 'rate',
      label: 'Attendance rate',
      value: `${attendanceStats.rate}%`,
      sub: `${attendanceStats.total} recorded days`,
      icon: TrendingUp,
    },
    {
      id: 'present',
      label: 'Days present',
      value: attendanceStats.presentCount,
      sub: `${attendanceStats.lateCount} late arrivals`,
      icon: UserCheck,
    },
    {
      id: 'leave',
      label: 'Leave / Absent',
      value: attendanceStats.leaveOrAbsent,
      sub: 'Total days off',
      icon: CalendarCheck,
    },
    {
      id: 'hours',
      label: 'Avg. daily hours',
      value: attendanceStats.avgDuration,
      sub: 'Logged check-in/out',
      icon: Clock,
    },
  ]

  return (
    <div className={styles.page}>
      {(employee.deviceConflict || duplicateHolder) && (
        <section className={styles.conflictBanner} role="alert">
          <AlertTriangle size={18} />
          <div className={styles.conflictText}>
            {duplicateHolder ? (
              <p>
                <strong>{duplicateHolder.name}</strong> also uses device Person ID #
                {getEmployeePersonId(employee)}. Two employees cannot share one ID: give one of
                them a different Person ID.
              </p>
            ) : (
              <p>
                On the device, Person ID #{getEmployeePersonId(employee)} is named{' '}
                <strong>{employee.deviceConflict.nameOnDevice}</strong>, not{' '}
                <strong>{employee.name}</strong>. Nothing is synced for this employee until you
                choose:
              </p>
            )}
            {!duplicateHolder && (
              <div className={styles.conflictActions}>
                <Button size="sm" variant="soft" onClick={handleUnlinkDevice}>
                  Different people: unlink
                </Button>
                <Button size="sm" variant="soft" onClick={handleUseDeviceName}>
                  Use device name
                </Button>
                <Button size="sm" variant="soft" onClick={handleOverwriteDeviceName} disabled={syncingTerminal}>
                  Rename on device
                </Button>
              </div>
            )}
          </div>
        </section>
      )}

      <section className={styles.heroCard}>
        <div className={styles.heroTop}>
          <div className={styles.heroMain}>
            <Avatar name={employee.name} size="xl" src={employee.photoURL} />
            <div className={styles.heroInfo}>
              <div className={styles.nameRow}>
                <h1 className={styles.name}>{employee.name}</h1>
                <span className={styles.codePill}>{employee.code}</span>
                <Badge tone={statusTone(employee.status)}>{employee.status}</Badge>
              </div>
              <p className={styles.roleLine}>
                {employee.role} · <span>{employee.department}</span>
              </p>
              <div className={styles.tags}>
                {canChangeEmploymentType ? (
                  <button
                    type="button"
                    className={`${styles.tag} ${styles.tagInteractive}`}
                    onClick={openTransitionModal}
                    title="Change employment type"
                  >
                    <Briefcase size={13} />
                    <span>{employee.type}</span>
                    <ArrowUpRight size={12} />
                  </button>
                ) : (
                  <span className={styles.tag}>
                    <Briefcase size={13} />
                    {employee.type}
                  </span>
                )}
                <span className={styles.tag}>
                  <MapPin size={13} />
                  {employee.location}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.heroSide}>
            <div className={styles.topActions}>
              {isEmployeeRole ? (
                <Button
                  variant="danger"
                  size="sm"
                  icon={LogOut}
                  onClick={() =>
                    setConfirmState({
                      title: 'Log out',
                      message: 'Are you sure you want to log out of GenLab Management?',
                      confirmLabel: 'Log out',
                      variant: 'danger',
                      icon: LogOut,
                      onConfirm: logout,
                    })
                  }
                >
                  Log out
                </Button>
              ) : (
                <>
                  <Button
                    variant="soft"
                    size="sm"
                    icon={ScanFace}
                    onClick={handlePushToTerminal}
                    disabled={syncingTerminal}
                  >
                    {syncingTerminal ? 'Syncing…' : 'Push to biometric device'}
                  </Button>
                  <Button variant="soft" size="sm" icon={Pencil} onClick={openEdit}>
                    Edit profile
                  </Button>
                  {employee.status !== 'Inactive' && (
                    <Button
                      variant="soft"
                      size="sm"
                      icon={UserMinus}
                      onClick={() =>
                        navigate(`/onboarding/employee?tab=offboarding&employee=${employee.id}`)
                      }
                    >
                      Offboard
                    </Button>
                  )}
                  <Button variant="danger" size="sm" icon={Trash2} onClick={handleRemove}>
                    Delete employee
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <dl className={styles.infoList}>
          {infoItems.map(({ icon: Icon, label, value, href, action }) => (
            <div key={label} className={styles.infoRow}>
              <dt className={styles.infoLabel}>
                <Icon size={15} />
                <span>{label}</span>
              </dt>
              <dd className={styles.infoValue}>
                {href ? (
                  <a href={href} className={styles.infoLink}>
                    {value}
                  </a>
                ) : (
                  value
                )}
                {action}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {!isEmployeeRole && (
        <section className={styles.kpiGrid} aria-label="Employee attendance summary">
          {kpis.map(({ id: kpiId, label, value, sub, icon: Icon }) => (
            <article key={kpiId} className={styles.kpiCard}>
              <span className={styles.kpiIcon}>
                <Icon size={18} strokeWidth={2.2} />
              </span>
              <div>
                <p className={styles.kpiValue}>{value}</p>
                <p className={styles.kpiLabel}>{label}</p>
                <p className={styles.kpiSub}>{sub}</p>
              </div>
            </article>
          ))}
        </section>
      )}

      {!isEmployeeRole && (
        <div className={styles.tabBar} role="tablist" aria-label="Employee sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'attendance'}
            onClick={() => setActiveTab('attendance')}
            className={`${styles.tabBtn} ${activeTab === 'attendance' ? styles.tabBtnActive : ''}`}
          >
            <CalendarCheck size={15} />
            <span>Attendance</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`${styles.tabBtn} ${activeTab === 'history' ? styles.tabBtnActive : ''}`}
          >
            <History size={15} />
            <span>Employment history</span>
            {employmentStages.length > 1 && (
              <span className={styles.tabCount}>{employmentStages.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'payslips'}
            onClick={() => setActiveTab('payslips')}
            className={`${styles.tabBtn} ${activeTab === 'payslips' ? styles.tabBtnActive : ''}`}
          >
            <FileText size={15} />
            <span>Pay slips</span>
          </button>
        </div>
      )}

      {!isEmployeeRole && activeTab === 'attendance' && (
        <section className={styles.card}>
          <SectionHeader
            title="Attendance calendar"
            subtitle="Daily check-ins, check-outs and biometric history"
            action={
              <Button
                variant="soft"
                size="sm"
                icon={RefreshCw}
                onClick={() => handleSyncEmployeeHistory(false)}
                disabled={syncingHistory}
              >
                {syncingHistory ? 'Syncing…' : 'Sync history'}
              </Button>
            }
          />

          {historyLoading ? (
            <DataStatus loading rows={3} label="Loading attendance calendar" />
          ) : (
            <>
              <div className={styles.calHeader}>
                <div className={styles.calNav}>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => shiftMonth(-1)}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <h3 className={styles.calMonthTitle}>{calendarTitle}</h3>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => shiftMonth(1)}
                    aria-label="Next month"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button type="button" className={styles.calTodayBtn} onClick={jumpToToday}>
                    Today
                  </button>
                </div>

                <div className={styles.calLegend}>
                  {ATTENDANCE_STATUSES.map((s) => (
                    <span key={s.id} className={styles.calLegendItem}>
                      <span className={`${styles.calDot} ${styles[`dot_${s.tone}`]}`} />
                      {s.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className={styles.calWeekdays}>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <span key={d} className={styles.calWeekday}>
                    {d}
                  </span>
                ))}
              </div>

              <div className={styles.calGrid}>
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} className={styles.calCellEmpty} />
                  const meta = cell.record ? statusMeta(cell.record.status) : null
                  const isTodayCell = cell.iso === today
                  const isSelected = cell.iso === selectedCalDate
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedCalDate(cell.iso)}
                      className={`${styles.calCell} ${
                        meta ? styles[`calTone_${meta.tone}`] : ''
                      } ${isTodayCell ? styles.calCellToday : ''} ${
                        isSelected ? styles.calCellSelected : ''
                      }`}
                    >
                      <div className={styles.calCellTop}>
                        <span className={styles.calDayNum}>{cell.day}</span>
                        {meta && (
                          <span className={`${styles.calStatusPill} ${styles[`pill_${meta.tone}`]}`}>
                            {meta.label}
                          </span>
                        )}
                      </div>
                      {cell.record && (cell.record.checkIn || cell.record.checkOut) && (
                        <div className={styles.calTimes}>
                          <span>
                            {cell.record.checkIn ? formatTime12h(cell.record.checkIn) : '—'}
                            {cell.record.checkOut ? ` – ${formatTime12h(cell.record.checkOut)}` : ''}
                          </span>
                          {cell.record.minutes > 0 && (
                            <span className={styles.calDuration}>
                              {formatDuration(cell.record.minutes)}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>

              <div className={styles.calSelectedBar}>
                <div className={styles.calSelectedDate}>
                  <strong>{formatDate(selectedCalDate, { weekday: 'long' })}</strong>
                  <span>{formatDate(selectedCalDate)}</span>
                </div>
                {selectedCalRecord ? (
                  <div className={styles.calSelectedDetails}>
                    {statusMeta(selectedCalRecord.status) && (
                      <Badge tone={statusMeta(selectedCalRecord.status).tone}>
                        {statusMeta(selectedCalRecord.status).label}
                        {selectedCalRecord.verifyMode ? ` · ${selectedCalRecord.verifyMode}` : ''}
                      </Badge>
                    )}
                    <span className={styles.calDetailItem}>
                      In: <strong>{formatTime12h(selectedCalRecord.checkIn)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Out: <strong>{formatTime12h(selectedCalRecord.checkOut)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Worked: <strong>{formatDuration(selectedCalRecord.minutes)}</strong>
                    </span>
                  </div>
                ) : (
                  <span className={styles.calSelectedEmpty}>No attendance recorded for this date.</span>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {!isEmployeeRole && activeTab === 'history' && (
        <section className={styles.card}>
          <SectionHeader
            title="Employment history"
            subtitle={`Role & employment progression for ${employee.name}`}
            action={
              canChangeEmploymentType ? (
                <Button size="sm" icon={ArrowUpRight} onClick={openTransitionModal}>
                  Change employment type
                </Button>
              ) : null
            }
          />

          <ol className={styles.timeline}>
            {reversedStages.map((stage, idx) => {
              const isCurrent = idx === 0 && employee.status !== 'Inactive' && !stage.endDate
              const effectiveEnd =
                stage.endDate || (employee.status === 'Inactive' ? employee.lastWorkingDay || '' : '')
              const durationLabel = stage.startDate
                ? formatExperience(stage.startDate, effectiveEnd)
                : ''
              const hasSalary = stage.salary !== '' && stage.salary != null && !Number.isNaN(Number(stage.salary))
              const canRevertThis =
                idx === 0 &&
                canChangeEmploymentType &&
                Array.isArray(employee.employmentHistory) &&
                employee.employmentHistory.length > 1

              return (
                <li key={stage.id} className={styles.timelineItem}>
                  <span
                    className={`${styles.timelineDot} ${isCurrent ? styles.timelineDotActive : ''}`}
                    aria-hidden="true"
                  />
                  <div className={styles.timelineContent}>
                    <div className={styles.timelineTop}>
                      <div className={styles.timelineTitleRow}>
                        <strong className={styles.timelineType}>{stage.type}</strong>
                        {isCurrent && <Badge tone="success">Current</Badge>}
                        {stage.role && <span className={styles.timelineRole}>· {stage.role}</span>}
                      </div>
                      {canRevertThis && (
                        <button
                          type="button"
                          className={styles.undoLink}
                          onClick={handleRevertLastTransition}
                        >
                          <RotateCcw size={12} />
                          <span>Undo</span>
                        </button>
                      )}
                    </div>

                    <div className={styles.timelineMeta}>
                      <span>
                        {stage.startDate ? formatDate(stage.startDate) : '—'} –{' '}
                        {effectiveEnd ? formatDate(effectiveEnd) : 'Present'}
                      </span>
                      {durationLabel && <span>· {durationLabel}</span>}
                      {hasSalary && (
                        <span>
                          · ₹{Number(stage.salary).toLocaleString('en-IN')}
                          {stage.type === 'Intern' || stage.type === 'Trainee' ? ' stipend' : '/mo'}
                        </span>
                      )}
                    </div>

                    {stage.note && <p className={styles.timelineNote}>{stage.note}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {!isEmployeeRole && activeTab === 'payslips' && (
        <section className={styles.card}>
          <SectionHeader
            title="Pay slips"
            subtitle={`Monthly salary statements for ${employee.name}`}
          />
          <div className={styles.historyEmpty}>
            <EmptyState
              icon={FileText}
              title="No pay slips yet"
              description={`Monthly pay slips for ${employee.name} will appear here once generated.`}
            />
          </div>
        </section>
      )}

      <Modal
        open={transitionOpen}
        onClose={closeTransitionModal}
        title="Change employment type"
        subtitle={`Transition ${employee.name} to a new employment stage`}
        width={460}
        footer={
          <>
            <Button variant="soft" onClick={closeTransitionModal} disabled={savingTransition}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="employment-transition-form"
              disabled={savingTransition}
            >
              {savingTransition ? 'Saving…' : 'Save change'}
            </Button>
          </>
        }
      >
        <form
          id="employment-transition-form"
          className={styles.transitionForm}
          onSubmit={handleTransitionSubmit}
          noValidate
        >
          <div className={styles.transitionPreview}>
            <span className={styles.stageChip}>{employee.type || 'Full-time'}</span>
            <ArrowRight size={14} className={styles.stageArrow} />
            <span
              className={`${styles.stageChip} ${
                transitionForm.nextType ? styles.stageChipNext : styles.stageChipMuted
              }`}
            >
              {transitionForm.nextType || 'Select new type'}
            </span>
          </div>

          <div className={styles.transitionRow}>
            <FormField label="New employment type" htmlFor="tr-type" required>
              <SelectInput
                id="tr-type"
                name="nextType"
                value={transitionForm.nextType}
                onChange={handleTransitionFieldChange}
                placeholder="Select type"
                options={EMPLOYMENT_TYPES.filter((t) => t !== employee.type)}
              />
            </FormField>

            <FormField label="Effective date" htmlFor="tr-date" required>
              <TextInput
                id="tr-date"
                name="effectiveDate"
                type="date"
                value={transitionForm.effectiveDate}
                onChange={handleTransitionFieldChange}
              />
            </FormField>
          </div>

          <div className={styles.transitionRow}>
            <FormField label="Designation" htmlFor="tr-role">
              <TextInput
                id="tr-role"
                name="role"
                placeholder="e.g. Frontend Developer"
                value={transitionForm.role}
                onChange={handleTransitionFieldChange}
              />
            </FormField>

            <FormField
              label={
                transitionForm.nextType === 'Intern' || transitionForm.nextType === 'Trainee'
                  ? 'Stipend (₹)'
                  : 'Monthly salary (₹)'
              }
              htmlFor="tr-salary"
            >
              <TextInput
                id="tr-salary"
                name="salary"
                type="number"
                min="0"
                placeholder="e.g. 25000"
                value={transitionForm.salary}
                onChange={handleTransitionFieldChange}
              />
            </FormField>
          </div>

          <FormField label="Note" htmlFor="tr-note">
            <TextareaInput
              id="tr-note"
              name="note"
              rows={2}
              placeholder="Optional note (e.g. Completed 3-month internship)"
              value={transitionForm.note}
              onChange={handleTransitionFieldChange}
            />
          </FormField>

          {transitionError && (
            <p className={styles.transitionError} role="alert">
              {transitionError}
            </p>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        icon={confirmState?.icon}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeDetailPage
