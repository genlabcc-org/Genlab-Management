import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Hash,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  ScanFace,
  Trash2,
  TrendingUp,
  UserCheck,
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
import {
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  WORK_LOCATIONS,
  statusTone,
} from '../../constants/employees.js'
import { ATTENDANCE_STATUSES, ATTENDED, statusMeta } from '../../constants/attendance.js'
import {
  formatDate,
  formatDuration,
  formatTime12h,
  fromISODate,
  minutesBetween,
  toISODate,
} from '../../utils/date.js'
import { isValidEmail } from '../../utils/validators.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import SectionHeader from '../../components/common/SectionHeader/SectionHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import styles from './EmployeeDetailPage.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

function formatExperience(joinDate) {
  if (!joinDate) return '—'
  const start = fromISODate(joinDate)
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const diffDays = Math.floor((todayStart - startDay) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return 'Starts soon'
  if (diffDays === 0) return 'Today (0 days)'

  let months = (todayStart.getFullYear() - startDay.getFullYear()) * 12 + (todayStart.getMonth() - startDay.getMonth())
  if (todayStart.getDate() < startDay.getDate()) months -= 1

  if (months <= 0) return `${diffDays} day${diffDays === 1 ? '' : 's'}`
  const years = Math.floor(months / 12)
  const remMonths = months % 12
  if (years === 0) return `${remMonths} mo${remMonths === 1 ? '' : 's'}`
  if (remMonths === 0) return `${years} yr${years === 1 ? '' : 's'}`
  return `${years} yr${years === 1 ? '' : 's'} ${remMonths} mo${remMonths === 1 ? '' : 's'}`
}

function validateEdit(values, existingEmails) {
  const errors = {}
  if (!values.name.trim()) errors.name = 'Full name is required.'
  if (!values.email.trim()) errors.email = 'Work email is required.'
  else if (!isValidEmail(values.email)) errors.email = 'Enter a valid email address.'
  else if (existingEmails.has(values.email.trim().toLowerCase()))
    errors.email = 'Another employee already uses this email.'
  if (values.phone && !PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = 'Enter a valid phone number.'
  if (!values.department) errors.department = 'Choose a department.'
  if (!values.role.trim()) errors.role = 'Job title is required.'
  if (!values.joinDate) errors.joinDate = 'Joining date is required.'
  return errors
}

function EmployeeDetailPage() {
  const { id } = useParams()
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

  const employee = useMemo(() => employees.find((emp) => emp.id === id), [employees, id])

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

  const [editOpen, setEditOpen] = useState(false)
  const [confirmState, setConfirmState] = useState(null)
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [syncingTerminal, setSyncingTerminal] = useState(false)
  const [syncingHistory, setSyncingHistory] = useState(false)
  const [autoSyncedForId, setAutoSyncedForId] = useState(null)
  const [activeTab, setActiveTab] = useState('attendance')
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [selectedCalDate, setSelectedCalDate] = useState(() => toISODate())
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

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

  const otherEmails = useMemo(
    () =>
      new Set(
        employees
          .filter((emp) => emp.id !== id)
          .map((emp) => (emp.email || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    [employees, id],
  )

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

  const openEdit = () => {
    setForm({
      name: employee.name || '',
      email: employee.email || '',
      personalEmail: employee.personalEmail || '',
      phone: employee.phone || '',
      department: employee.department || '',
      role: employee.role || '',
      reportingTo: employee.reportingTo || '',
      dob: employee.dob || '',
      shiftTiming: employee.shiftTiming || '',
      type: employee.type || 'Full-time',
      location: employee.location || 'Office',
      joinDate: employee.joinDate || today,
      status: employee.status || 'Active',
      devicePersonId: getEmployeePersonId(employee),
    })
    setErrors({})
    setEditOpen(true)
  }

  const handleFormChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const showError = (err) => setToast(errorToast(dbErrorMessage(err)))

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const nextErrors = validateEdit(form, otherEmails)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    const devicePersonId = String(form.devicePersonId || '').trim()
    const holder = devicePersonId
      ? employees.find(
          (e) =>
            e.id !== employee.id &&
            String(e.devicePersonId || '').trim().toLowerCase() === devicePersonId.toLowerCase(),
        )
      : null
    if (holder) {
      setErrors((prev) => ({ ...prev, devicePersonId: `Already used by ${holder.name}.` }))
      return
    }
    const personIdChanged = devicePersonId !== getEmployeePersonId(employee)
    const nextName = form.name.trim()
    const nextEmail = form.email.trim().toLowerCase()
    const nextPhone = form.phone.trim()
    // Name, phone, email, and Person ID also live on the biometric device.
    const deviceDetailsChanged =
      nextName !== employee.name ||
      nextPhone !== (employee.phone || '') ||
      nextEmail !== (employee.email || '').toLowerCase() ||
      devicePersonId !== getEmployeePersonId(employee)

    setSaving(true)
    try {
      const updatedPatch = {
        ...form,
        name: nextName,
        email: nextEmail,
        personalEmail: String(form.personalEmail || '').trim().toLowerCase(),
        phone: nextPhone,
        role: form.role.trim(),
        reportingTo: String(form.reportingTo || '').trim(),
        dob: form.dob || '',
        shiftTiming: String(form.shiftTiming || '').trim(),
        devicePersonId,
        // A new Person ID is a different device record: forget the old name and any conflict.
        ...(personIdChanged ? { deviceName: '', deviceConflict: null } : {}),
        ...(deviceDetailsChanged && devicePersonId ? { deviceSyncPending: true } : {}),
      }
      await updateEmployee(employee.id, updatedPatch)
      setEditOpen(false)

      const cfg = loadDeviceConfig()
      if (deviceDetailsChanged && devicePersonId && canReachDevice(cfg)) {
        try {
          const pushed = await pushSingleEmployeeToHikvision(cfg, { ...employee, ...updatedPatch })
          await updateEmployee(employee.id, {
            deviceSyncPending: false,
            deviceName: nextName,
            deviceConflict: null,
          })
          setToast(
            personIdChanged && employee.devicePersonId
              ? `Profile updated and synced as Person ID #${devicePersonId}. The old ID #${employee.devicePersonId} is still on the device; remove it there if nobody uses it.`
              : pushed.accessLevelError
                ? `Profile saved, but Hik-Connect could not add this person to the door access level, so the device may not update: ${pushed.accessLevelError}`
                : 'Profile updated. The device shows the change within a minute or two.',
          )
        } catch (devErr) {
          if (devErr.conflict) {
            await updateEmployee(employee.id, {
              deviceSyncPending: false,
              deviceConflict: { nameOnDevice: devErr.nameOnDevice },
            }).catch(() => {})
          }
          setToast(
            errorToast(
              devErr.conflict
                ? `Profile saved. On the device, Person ID #${devicePersonId} belongs to "${devErr.nameOnDevice}", so it was not renamed.`
                : `Profile saved in DB, but device sync failed: ${devErr.message || 'will retry on next sync'}.`,
            ),
          )
        }
      } else {
        setToast('Employee profile updated.')
      }
    } catch (err) {
      showError(err)
    }
    setSaving(false)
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
    { icon: Building2, label: 'Department', value: employee.department },
    { icon: Briefcase, label: 'Designation', value: employee.role },
    ...(employee.reportingTo
      ? [{ icon: UserCheck, label: 'Reporting to', value: employee.reportingTo }]
      : []),
    ...(employee.shiftTiming
      ? [{ icon: Clock, label: 'Shift timing', value: employee.shiftTiming }]
      : []),
    { icon: Users, label: 'Employment type', value: employee.type },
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
      value: formatExperience(employee.joinDate),
    },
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
                <span className={styles.tag}>
                  <Briefcase size={13} />
                  {employee.type}
                </span>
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
                  <Button variant="danger" size="sm" icon={Trash2} onClick={handleRemove}>
                    Delete employee
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <dl className={styles.infoList}>
          {infoItems.map(({ icon: Icon, label, value, href }) => (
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

      {form && (
        <Modal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          title={`Edit ${employee.name}`}
          subtitle={`Employee ID ${employee.code}`}
          footer={
            <>
              <Button variant="soft" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="edit-employee-form" disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          }
        >
          <form id="edit-employee-form" onSubmit={handleEditSubmit} noValidate className={styles.form}>
            <div className={styles.formGrid}>
              <FormField label="Full name" htmlFor="edit-name" error={errors.name} required>
                <TextInput
                  id="edit-name"
                  name="name"
                  value={form.name}
                  onChange={handleFormChange}
                  invalid={Boolean(errors.name)}
                />
              </FormField>

              <FormField label="Work email" htmlFor="edit-email" error={errors.email} required>
                <TextInput
                  id="edit-email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleFormChange}
                  invalid={Boolean(errors.email)}
                />
              </FormField>

              <FormField label="Phone" htmlFor="edit-phone" error={errors.phone} hint="Optional">
                <TextInput
                  id="edit-phone"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={handleFormChange}
                  invalid={Boolean(errors.phone)}
                />
              </FormField>

              <FormField label="Department" htmlFor="edit-department" error={errors.department} required>
                <SelectInput
                  id="edit-department"
                  name="department"
                  value={form.department}
                  onChange={handleFormChange}
                  options={DEPARTMENTS}
                  invalid={Boolean(errors.department)}
                />
              </FormField>

              <FormField label="Job title" htmlFor="edit-role" error={errors.role} required>
                <TextInput
                  id="edit-role"
                  name="role"
                  value={form.role}
                  onChange={handleFormChange}
                  invalid={Boolean(errors.role)}
                />
              </FormField>

              <FormField label="Employment type" htmlFor="edit-type">
                <SelectInput
                  id="edit-type"
                  name="type"
                  value={form.type}
                  onChange={handleFormChange}
                  options={EMPLOYMENT_TYPES}
                />
              </FormField>

              <FormField label="Work location" htmlFor="edit-location">
                <SelectInput
                  id="edit-location"
                  name="location"
                  value={form.location}
                  onChange={handleFormChange}
                  options={WORK_LOCATIONS}
                />
              </FormField>

              <FormField label="Joining date" htmlFor="edit-joinDate" error={errors.joinDate} required>
                <TextInput
                  id="edit-joinDate"
                  name="joinDate"
                  type="date"
                  value={form.joinDate}
                  onChange={handleFormChange}
                  invalid={Boolean(errors.joinDate)}
                />
              </FormField>

              <FormField label="Status" htmlFor="edit-status">
                <SelectInput
                  id="edit-status"
                  name="status"
                  value={form.status}
                  onChange={handleFormChange}
                  options={EMPLOYEE_STATUSES.map((s) => s.value)}
                />
              </FormField>

              <FormField
                label="Terminal Person ID"
                htmlFor="edit-devicePersonId"
                hint="Must match this person's Employee No on the device"
                error={errors.devicePersonId}
              >
                <TextInput
                  id="edit-devicePersonId"
                  name="devicePersonId"
                  value={form.devicePersonId || ''}
                  onChange={handleFormChange}
                  placeholder="e.g. 1"
                />
              </FormField>
            </div>
          </form>
        </Modal>
      )}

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
