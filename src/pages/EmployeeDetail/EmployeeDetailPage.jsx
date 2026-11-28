import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  Clock,
  Hash,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Trash2,
  TrendingUp,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import { firestoreMessage } from '../../utils/firestoreError.js'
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
  SHIFT_START,
  statusMeta,
} from '../../constants/attendance.js'
import {
  currentTime,
  formatDate,
  formatDuration,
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

function EmployeeDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    updateEmployee,
    removeEmployee,
    saveAttendance,
    clearAttendance,
  } = useEmployees()
  const { records: attendanceRecords, loading: historyLoading } = useEmployeeAttendance(id)

  const employee = useMemo(() => employees.find((emp) => emp.id === id), [employees, id])

  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const today = toISODate()
  const todayRecord = attendanceRecords.find((r) => r.date === today) || {}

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
      phone: employee.phone || '',
      department: employee.department || '',
      role: employee.role || '',
      type: employee.type || 'Full-time',
      location: employee.location || 'Office',
      joinDate: employee.joinDate || today,
      status: employee.status || 'Active',
    })
    setErrors({})
    setEditOpen(true)
  }

  const handleFormChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const showError = (err) => setToast(errorToast(firestoreMessage(err)))

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const nextErrors = validateEdit(form, otherEmails)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSaving(true)
    try {
      await updateEmployee(employee.id, {
        ...form,
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        role: form.role.trim(),
      })
      setEditOpen(false)
      setToast('Employee profile updated.')
    } catch (err) {
      showError(err)
    }
    setSaving(false)
  }

  const handleRemove = async () => {
    if (!window.confirm(`Remove ${employee.name} (${employee.code}) from employees?`)) return
    try {
      await removeEmployee(employee.id)
      navigate('/employees')
    } catch (err) {
      showError(err)
    }
  }

  const handleTodayStatus = (status) => {
    if (todayRecord.status === status) {
      clearAttendance(today, employee.id)
        .then(() => setToast("Cleared today's attendance."))
        .catch(showError)
      return
    }
    const patch =
      status === 'absent' || status === 'leave'
        ? { status, checkIn: '', checkOut: '' }
        : { status, checkIn: todayRecord.checkIn || (status === 'late' ? currentTime() : SHIFT_START) }
    saveAttendance(today, employee.id, patch)
      .then(() =>
        setToast(`Marked ${employee.name} as ${statusMeta(status)?.label.toLowerCase()} for today.`),
      )
      .catch(showError)
  }

  const infoItems = [
    { icon: Hash, label: 'Employee ID', value: employee.code },
    { icon: Mail, label: 'Work email', value: employee.email, href: `mailto:${employee.email}` },
    {
      icon: Phone,
      label: 'Phone',
      value: employee.phone || 'Not provided',
      href: employee.phone ? `tel:${employee.phone}` : undefined,
    },
    { icon: Building2, label: 'Department', value: employee.department },
    { icon: Briefcase, label: 'Job title', value: employee.role },
    { icon: Users, label: 'Employment type', value: employee.type },
    { icon: MapPin, label: 'Work location', value: employee.location },
    {
      icon: CalendarDays,
      label: 'Joined date',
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
        <Link to="/employees" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to employees</span>
        </Link>

        <div className={styles.topActions}>
          <Button variant="surface" icon={Pencil} onClick={openEdit}>
            Edit profile
          </Button>
          <Button variant="danger" icon={Trash2} onClick={handleRemove}>
            Remove
          </Button>
        </div>
      </div>

      <section className={styles.heroCard}>
        <div className={styles.heroMain}>
          <Avatar name={employee.name} size="xl" />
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
        </div>
      </section>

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

      <div className={styles.contentGrid}>
        <div className={styles.leftCol}>
          <section className={styles.card}>
            <SectionHeader
              title="Employee details"
              action={
                <Button variant="soft" size="sm" icon={Pencil} onClick={openEdit}>
                  Edit
                </Button>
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
                      <Avatar name={peer.name} size="sm" />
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

        <section className={styles.card}>
          <SectionHeader
            title="Attendance log"
            subtitle="Recent daily check-ins and status history"
            action={
              <Link to="/attendance" className={styles.textLink}>
                Open attendance →
              </Link>
            }
          />

          {historyLoading ? (
            <DataStatus loading rows={3} label="Loading attendance log" />
          ) : history.length === 0 ? (
            <div className={styles.historyEmpty}>
              <EmptyState
                icon={CalendarCheck}
                title="No attendance records yet"
                description="Mark today's status above or visit the Attendance page to log hours."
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
                          {meta ? <Badge tone={meta.tone}>{meta.label}</Badge> : '—'}
                        </td>
                        <td className={styles.mono}>{row.checkIn || '—'}</td>
                        <td className={styles.mono}>{row.checkOut || '—'}</td>
                        <td className={styles.mono}>{formatDuration(row.minutes)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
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
            </div>
          </form>
        </Modal>
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeDetailPage
