import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  Camera,
  Clock,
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
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import {
  canReachDevice,
  captureFaceFromHikvisionTerminal,
  deleteEmployeeFromHikvision,
  getEmployeePersonId,
  loadDeviceConfig,
  pullEmployeeHistoryFromHikvision,
  pushSingleEmployeeToHikvision,
  uploadEmployeeFaceToHikvision,
} from '../../services/hikvisionService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  WORK_LOCATIONS,
  statusTone,
} from '../../constants/employees.js'
import {
  ATTENDANCE_STATUSES,
  ATTENDED,
  LATE_AFTER,
  statusMeta,
} from '../../constants/attendance.js'
import {
  currentTime,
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
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import SectionHeader from '../../components/common/SectionHeader/SectionHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import styles from './EmployeeDetailPage.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

function formatTenure(joinDate) {
  if (!joinDate) return '—'
  const start = fromISODate(joinDate)
  const now = new Date()
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth())
  if (months < 0) return 'Starts soon'
  if (months === 0) return 'Joined this month'
  const years = Math.floor(months / 12)
  const remMonths = months % 12
  if (years === 0) return `${remMonths} mo${remMonths > 1 ? 's' : ''}`
  if (remMonths === 0) return `${years} yr${years > 1 ? 's' : ''}`
  return `${years}y ${remMonths}m`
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

function readAuthRole() {
  try {
    return localStorage.getItem('genlab.auth.role') || 'admin'
  } catch {
    return 'admin'
  }
}

function EmployeeDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const isEmployeeRole = readAuthRole() === 'employee'
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    updateEmployee,
    removeEmployee,
    saveAttendance,
    clearAttendance,
    ingestDevicePunches,
  } = useEmployees()
  const { records: attendanceRecords, loading: historyLoading } = useEmployeeAttendance(id)

  const employee = useMemo(() => employees.find((emp) => emp.id === id), [employees, id])

  const [editOpen, setEditOpen] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [syncingTerminal, setSyncingTerminal] = useState(false)
  const [syncingHistory, setSyncingHistory] = useState(false)
  const [autoSyncedForId, setAutoSyncedForId] = useState(null)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [capturedFace, setCapturedFace] = useState('')
  const [timePrompt, setTimePrompt] = useState(null)
  const [timeError, setTimeError] = useState('')
  const [toast, setToast] = useState('')
  const faceInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const clearToast = useCallback(() => setToast(''), [])

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [])

  const closeCaptureModal = useCallback(() => {
    stopWebcam()
    setCaptureOpen(false)
    setCapturedFace('')
  }, [stopWebcam])

  useEffect(() => () => stopWebcam(), [stopWebcam])

  const today = toISODate()
  const todayRecord = attendanceRecords.find((r) => r.date === today) || {}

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

  const peers = useMemo(() => {
    if (!employee) return []
    return employees.filter((emp) => emp.department === employee.department && emp.id !== employee.id)
  }, [employees, employee])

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
          .map((emp) => emp.email.toLowerCase()),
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

  const handleRemove = async () => {
    if (!window.confirm(`Remove ${employee.name} (${employee.code}) from employees?`)) return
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
  const handleOverwriteDeviceName = async () => {
    const onDevice = employee.deviceConflict?.nameOnDevice
    if (
      !window.confirm(
        `Rename device Person ID #${getEmployeePersonId(employee)} from "${onDevice}" to "${employee.name}"? Only do this if they are the same person.`,
      )
    ) {
      return
    }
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
  }

  /** Conflict fix 3: the device name is the right one — use it in the app. */
  const handleUseDeviceName = async () => {
    const onDevice = employee.deviceConflict?.nameOnDevice
    if (!onDevice || !window.confirm(`Rename this employee from "${employee.name}" to "${onDevice}"?`)) return
    try {
      await updateEmployee(employee.id, { name: onDevice, deviceName: onDevice, deviceConflict: null })
      setToast(`Renamed to "${onDevice}" to match the device.`)
    } catch (err) {
      showError(err)
    }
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

  const handleFaceUpload = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const cfg = loadDeviceConfig()

    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = async () => {
        const maxDim = 600
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          } else {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(img, 0, 0, width, height)
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.85)

        setSyncingTerminal(true)
        try {
          if (!canReachDevice(cfg)) {
            await updateEmployee(employee.id, {
              numOfFace: 1,
              photoURL: jpegDataUrl,
              deviceSyncPending: true,
              pendingFaceBase64: jpegDataUrl,
            })
            setToast(`Saved the photo of ${employee.name}. It is waiting to be sent to the device.`)
            setSyncingTerminal(false)
            return
          }
          const { employeeNo } = await uploadEmployeeFaceToHikvision(cfg, employee, jpegDataUrl)
          await updateEmployee(employee.id, { numOfFace: 1, photoURL: jpegDataUrl })
          setToast(`Uploaded face photo for ${employee.name} (#${employeeNo}) to DS-K1T320EFWX!`)
        } catch (err) {
          setToast(errorToast(err.message || 'Failed to upload face to terminal.'))
        }
        setSyncingTerminal(false)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  const openWebcamCapture = async () => {
    setCapturedFace('')
    setCaptureOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      })
      streamRef.current = stream
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream
      })
    } catch {
      setToast(errorToast('Could not access camera. Allow camera permission or use terminal capture.'))
    }
  }

  const snapWebcamPhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const size = Math.min(video.videoWidth, video.videoHeight)
    const sx = Math.floor((video.videoWidth - size) / 2)
    const sy = Math.floor((video.videoHeight - size) / 2)
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 600
    canvas.getContext('2d').drawImage(video, sx, sy, size, size, 0, 0, 600, 600)
    setCapturedFace(canvas.toDataURL('image/jpeg', 0.88))
    stopWebcam()
  }

  const snapFromTerminalCamera = async () => {
    const cfg = loadDeviceConfig()
    if (!canReachDevice(cfg)) {
      setToast(errorToast('Configure your Hikvision terminal password in Attendance → Biometric device first.'))
      return
    }
    setSyncingTerminal(true)
    try {
      const base64 = await captureFaceFromHikvisionTerminal(cfg)
      if (base64) {
        stopWebcam()
        setCapturedFace(base64)
      }
    } catch (err) {
      setToast(errorToast(err.message || 'Could not capture from terminal camera.'))
    }
    setSyncingTerminal(false)
  }

  const saveCapturedFaceToDevice = async () => {
    if (!capturedFace) return
    const cfg = loadDeviceConfig()
    setSyncingTerminal(true)
    try {
      await updateEmployee(employee.id, {
        photoURL: capturedFace,
        numOfFace: 1,
        // Stays queued until the device confirms it.
        deviceSyncPending: true,
        pendingFaceBase64: capturedFace,
      })
      if (canReachDevice(cfg)) {
        const { employeeNo } = await uploadEmployeeFaceToHikvision(cfg, employee, capturedFace)
        await updateEmployee(employee.id, { deviceSyncPending: false, pendingFaceBase64: '' })
        setToast(`Captured face photo enrolled on DS-K1T320EFWX for ${employee.name} (#${employeeNo})!`)
      } else {
        setToast(`Saved face photo for ${employee.name} and queued for DS-K1T320EFWX sync.`)
      }
      closeCaptureModal()
    } catch (err) {
      setToast(errorToast(err.message || 'Failed to upload captured face to terminal.'))
    }
    setSyncingTerminal(false)
  }

  const handleTodayStatus = (status) => {
    if (todayRecord.status === status) {
      clearAttendance(today, employee.id)
        .then(() => setToast("Cleared today's attendance."))
        .catch(showError)
      return
    }
    if (status === 'absent' || status === 'leave') {
      saveAttendance(today, employee.id, { status, checkIn: '', checkOut: '', source: 'manual' })
        .then(() =>
          setToast(`Marked ${employee.name} as ${statusMeta(status)?.label.toLowerCase()} for today.`),
        )
        .catch(showError)
      return
    }
    setTimeError('')
    setTimePrompt({
      status,
      checkIn: todayRecord.checkIn || '',
      checkOut: todayRecord.checkOut || '',
    })
  }

  const handleTimePromptSubmit = (e) => {
    e.preventDefault()
    if (!timePrompt) return
    const checkIn = String(timePrompt.checkIn || '').trim()
    const checkOut = String(timePrompt.checkOut || '').trim()
    if (!checkIn) {
      setTimeError('Please enter a check-in time.')
      return
    }
    const resolvedStatus =
      timePrompt.status === 'half-day'
        ? 'half-day'
        : checkIn > LATE_AFTER
          ? 'late'
          : 'present'
    saveAttendance(today, employee.id, {
      status: resolvedStatus,
      checkIn,
      checkOut,
      ...(checkOut !== (todayRecord.checkOut || '') ? { checkOutSource: 'manual' } : {}),
      source: 'manual',
    })
      .then(() => {
        setToast(
          `Marked ${employee.name} as ${statusMeta(resolvedStatus)?.label.toLowerCase()} (${formatTime12h(checkIn)}${
            checkOut ? ` – ${formatTime12h(checkOut)}` : ''
          }).`,
        )
        setTimePrompt(null)
        setTimeError('')
      })
      .catch(showError)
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
    { icon: Mail, label: 'Org. email', value: employee.email, href: `mailto:${employee.email}` },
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
      label: 'Start date',
      value: `${formatDate(employee.joinDate)} (${formatTenure(employee.joinDate)})`,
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
      <div className={styles.topBar}>
        <Link to={isEmployeeRole ? '/employee-dashboard' : '/employees'} className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>{isEmployeeRole ? 'Back to dashboard' : 'Back to employees'}</span>
        </Link>

        <div className={styles.topActions}>
          {isEmployeeRole ? (
            <Button variant="danger" icon={LogOut} onClick={() => setConfirmLogout(true)}>
              Log out
            </Button>
          ) : (
            <>
              <Button
                variant="surface"
                icon={ScanFace}
                onClick={handlePushToTerminal}
                disabled={syncingTerminal}
              >
                {syncingTerminal ? 'Syncing…' : 'Push to terminal'}
              </Button>
              <Button
                variant="surface"
                icon={Camera}
                onClick={openWebcamCapture}
                disabled={syncingTerminal}
              >
                Capture face
              </Button>
              <Button
                variant="surface"
                icon={Upload}
                onClick={() => faceInputRef.current?.click()}
                disabled={syncingTerminal}
              >
                Upload face
              </Button>
              <input
                ref={faceInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={handleFaceUpload}
              />
              <Button variant="surface" icon={Pencil} onClick={openEdit}>
                Edit profile
              </Button>
              <Button variant="danger" icon={Trash2} onClick={handleRemove}>
                Remove
              </Button>
            </>
          )}
        </div>
      </div>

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
              <span className={styles.tag}>
                <CalendarDays size={13} />
                Tenure: {formatTenure(employee.joinDate)}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.heroSide}>
          <div className={styles.quickContact}>
            <a href={`mailto:${employee.email}`} className={styles.contactBtn}>
              <Mail size={15} />
              <span>Send email</span>
            </a>
            {employee.phone && (
              <a href={`tel:${employee.phone}`} className={styles.contactBtn}>
                <Phone size={15} />
                <span>Call</span>
              </a>
            )}
          </div>

          {!isEmployeeRole && (
            <div className={styles.todayBox}>
              <span className={styles.todayLabel}>Today&apos;s attendance</span>
              <div className={styles.statusButtons}>
                {ATTENDANCE_STATUSES.map((s) => {
                  const active = todayRecord.status === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleTodayStatus(s.id)}
                      className={`${styles.statusBtn} ${active ? styles[`tone_${s.tone}`] : ''}`}
                      title={s.label}
                    >
                      {s.short}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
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

      <div className={`${styles.contentGrid} ${isEmployeeRole ? styles.contentGridSingle : ''}`}>
        <div className={styles.leftCol}>
          <section className={styles.card}>
            <SectionHeader
              title="Employee details"
              action={
                !isEmployeeRole && (
                  <Button variant="soft" size="sm" icon={Pencil} onClick={openEdit}>
                    Edit
                  </Button>
                )
              }
            />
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

          <section className={styles.card}>
            <SectionHeader
              title={`${employee.department} team`}
              subtitle={`${peers.length} other member${peers.length === 1 ? '' : 's'}`}
            />
            {peers.length === 0 ? (
              <p className={styles.emptyNote}>No other employees in {employee.department}.</p>
            ) : (
              <ul className={styles.peerList}>
                {peers.map((peer) => (
                  <li key={peer.id}>
                    <Link to={`/employees/${peer.id}`} className={styles.peerItem}>
                      <Avatar name={peer.name} size="sm" src={peer.photoURL} />
                      <div className={styles.peerText}>
                        <p className={styles.peerName}>{peer.name}</p>
                        <p className={styles.peerRole}>{peer.role}</p>
                      </div>
                      <Badge tone={statusTone(peer.status)}>{peer.status}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {!isEmployeeRole && (
          <section className={styles.card}>
            <SectionHeader
              title="Attendance log"
              subtitle="All daily check-ins, check-outs and biometric history"
              action={
                <div className={styles.topActions}>
                  <Button
                    variant="soft"
                    size="sm"
                    icon={RefreshCw}
                    onClick={() => handleSyncEmployeeHistory(false)}
                    disabled={syncingHistory}
                  >
                    {syncingHistory ? 'Syncing…' : 'Sync history'}
                  </Button>
                  <Link to="/attendance" className={styles.textLink}>
                    Open attendance →
                  </Link>
                </div>
              }
            />

            {historyLoading ? (
              <DataStatus loading rows={3} label="Loading attendance log" />
            ) : history.length === 0 ? (
              <div className={styles.historyEmpty}>
                <EmptyState
                  icon={CalendarCheck}
                  title="No attendance records yet"
                  description="Click 'Sync history' above to pull punches from DS-K1T320EFWX or mark today's status."
                  action={
                    <Button
                      variant="soft"
                      size="sm"
                      icon={RefreshCw}
                      onClick={() => handleSyncEmployeeHistory(false)}
                      disabled={syncingHistory}
                    >
                      {syncingHistory ? 'Syncing…' : 'Pull from terminal'}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Check in</th>
                      <th>Check out</th>
                      <th>Worked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row) => {
                      const meta = statusMeta(row.status)
                      return (
                        <tr key={row.date}>
                          <td>
                            <p className={styles.dateMain}>{formatDate(row.date)}</p>
                            <p className={styles.dateSub}>
                              {formatDate(row.date, { weekday: 'long' })}
                            </p>
                          </td>
                          <td>
                            {meta ? (
                              <Badge tone={meta.tone}>
                                {meta.label}
                                {row.verifyMode ? ` · ${row.verifyMode}` : ''}
                              </Badge>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className={styles.mono}>{formatTime12h(row.checkIn)}</td>
                          <td className={styles.mono}>{formatTime12h(row.checkOut)}</td>
                          <td className={styles.mono}>{formatDuration(row.minutes)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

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

      <Modal
        open={captureOpen}
        onClose={closeCaptureModal}
        title={`Capture face for ${employee.name}`}
        subtitle={`Enrolls directly on Hikvision DS-K1T320EFWX (#${getEmployeePersonId(employee)})`}
        width={460}
        footer={
          <>
            <Button variant="soft" onClick={closeCaptureModal}>
              Cancel
            </Button>
            {capturedFace ? (
              <>
                <Button variant="soft" icon={Camera} onClick={openWebcamCapture}>
                  Retake
                </Button>
                <Button
                  icon={ScanFace}
                  onClick={saveCapturedFaceToDevice}
                  disabled={syncingTerminal}
                >
                  {syncingTerminal ? 'Enrolling…' : 'Send face to device'}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="soft"
                  icon={ScanFace}
                  onClick={snapFromTerminalCamera}
                  disabled={syncingTerminal}
                >
                  {syncingTerminal ? 'Capturing…' : 'Snap on terminal'}
                </Button>
                <Button icon={Camera} onClick={snapWebcamPhoto}>
                  Take photo
                </Button>
              </>
            )}
          </>
        }
      >
        <div className={styles.captureModalBody}>
          {capturedFace ? (
            <img src={capturedFace} alt="Captured face" className={styles.capturedPreviewImg} />
          ) : (
            <div className={styles.captureVideoBox}>
              <video ref={videoRef} autoPlay playsInline muted className={styles.captureVideo} />
              <div className={styles.captureGuide} />
            </div>
          )}
        </div>
      </Modal>

      {timePrompt && (
        <Modal
          open={Boolean(timePrompt)}
          onClose={() => setTimePrompt(null)}
          title={`Enter time for ${employee.name}`}
          subtitle={`${formatDate(today)} · Status: ${statusMeta(timePrompt.status)?.label || 'Present'}`}
          width={420}
          footer={
            <>
              <Button variant="soft" onClick={() => setTimePrompt(null)}>
                Cancel
              </Button>
              <Button
                variant="soft"
                onClick={() =>
                  setTimePrompt((prev) => ({ ...prev, checkIn: currentTime() }))
                }
              >
                Use current time
              </Button>
              <Button type="submit" form="emp-manual-time-form">
                Update attendance
              </Button>
            </>
          }
        >
          <form
            id="emp-manual-time-form"
            onSubmit={handleTimePromptSubmit}
            className={styles.form}
          >
            <FormField
              label="Check-in time"
              htmlFor="emp-manual-checkin"
              error={timeError}
              required
            >
              <TextInput
                id="emp-manual-checkin"
                type="time"
                value={timePrompt.checkIn}
                onChange={(e) => {
                  setTimePrompt((prev) => ({ ...prev, checkIn: e.target.value }))
                  if (timeError) setTimeError('')
                }}
                invalid={Boolean(timeError)}
                autoFocus
              />
            </FormField>

            <FormField
              label="Check-out time (optional)"
              htmlFor="emp-manual-checkout"
              hint="Leave empty if still checked in"
            >
              <TextInput
                id="emp-manual-checkout"
                type="time"
                value={timePrompt.checkOut}
                onChange={(e) =>
                  setTimePrompt((prev) => ({ ...prev, checkOut: e.target.value }))
                }
              />
            </FormField>
          </form>
        </Modal>
      )}

      <Modal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Log out"
        subtitle="Are you sure you want to log out of GenLab Management?"
        width={420}
        footer={
          <>
            <Button variant="soft" onClick={() => setConfirmLogout(false)}>
              Cancel
            </Button>
            <Button variant="danger" icon={LogOut} onClick={logout}>
              Log out
            </Button>
          </>
        }
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeDetailPage
