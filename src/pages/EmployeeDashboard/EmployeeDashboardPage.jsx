import { useCallback, useMemo, useState } from 'react'
import {
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ListTodo,
  LogIn,
  LogOut,
  MessageSquareText,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import { createLeaveRequest } from '../../services/db/leaveRequestsService.js'
import Button from '../../components/common/Button/Button.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import CreateLeaveForm from '../../components/leaves/CreateLeaveForm/CreateLeaveForm.jsx'
import { statusMeta } from '../../constants/attendance.js'
import { formatDate, formatTime12h, toISODate } from '../../utils/date.js'
import styles from './EmployeeDashboardPage.module.css'

const DASHBOARD_ITEMS = [
  { label: 'Payslips', icon: BriefcaseBusiness },
  { label: 'Attendance', icon: CalendarCheck, action: 'calendar' },
  { label: 'Tasks', icon: ListTodo },
  { label: 'HR Requests', icon: MessageSquareText },
  { label: 'Leaves', icon: CalendarDays, action: 'leaves' },
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function nameFromEmail(email = '') {
  const username = email.split('@')[0] || ''
  return username
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(' ')
}

function EmployeeDashboardPage() {
  const { user } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError } = useEmployees()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [toast, setToast] = useState('')
  const [submittedLeave, setSubmittedLeave] = useState(null)
  const [selectedDate, setSelectedDate] = useState(toISODate)
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const clearToast = useCallback(() => setToast(''), [])
  const employeeName = nameFromEmail(user?.email) || user?.name || 'Employee'
  const showCalendar = pathname === '/employee-dashboard/attendance'
  const showLeaves = pathname === '/employee-dashboard/leaves'
  const showUnderProgress = () => setToast('Under progress')
  const employee = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    return employees.find((item) => String(item.email || '').trim().toLowerCase() === email)
  }, [employees, user?.email])
  const {
    records: attendanceRecords,
    loading: attendanceLoading,
    error: attendanceError,
  } = useEmployeeAttendance(employee?.id)
  const selectedAttendance = attendanceRecords.find((record) => record.date === selectedDate)
  const attendanceStatus = selectedAttendance?.status
  const dayType =
    attendanceStatus === 'half-day'
      ? 'Half day'
      : attendanceStatus === 'present' || attendanceStatus === 'late'
        ? 'Full day'
        : statusMeta(attendanceStatus)?.label || 'No record'

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1)
    const daysInMonth = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth() + 1,
      0,
    ).getDate()
    return [
      ...Array.from({ length: firstOfMonth.getDay() }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) =>
        toISODate(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index + 1)),
      ),
    ]
  }, [visibleMonth])

  const moveMonth = (amount) => {
    setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + amount, 1))
  }

  const openAttendanceCalendar = () => {
    const today = toISODate()
    const now = new Date()
    setSelectedDate(today)
    setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1))
    navigate('/employee-dashboard/attendance')
  }

  const openLeavesForm = () => {
    navigate('/employee-dashboard/leaves')
  }

  const handleLeaveSave = async (data) => {
    const request = await createLeaveRequest(data, employee?.id)
    setSubmittedLeave(request)
  }

  return (
    <div className={`${styles.page} ${showCalendar ? styles.attendancePage : ''}`}>
      {showCalendar ? (
        <>
          <PageHeader
            title="Attendance calendar"
            subtitle={`Select a date for ${employeeName}.`}
            actions={
              <Button
                variant="surface"
                icon={ChevronLeft}
                onClick={() => navigate('/employee-dashboard')}
              >
                Dashboard
              </Button>
            }
          />
          <div className={styles.attendanceLayout}>
            <section className={styles.calendarPanel} aria-label="Select attendance date">
            <div className={styles.calendar}>
              <div className={styles.calendarHeader}>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => moveMonth(-1)}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={18} />
                </button>
                <h3>
                  {visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </h3>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => moveMonth(1)}
                  aria-label="Next month"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className={styles.calendarGrid} role="grid" aria-label="Choose attendance date">
                {WEEKDAYS.map((day) => (
                  <span key={day} className={styles.weekday} role="columnheader">
                    {day}
                  </span>
                ))}
                {calendarDays.map((iso, index) =>
                  iso ? (
                    <button
                      key={iso}
                      type="button"
                      role="gridcell"
                      aria-label={formatDate(iso, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                      aria-pressed={selectedDate === iso}
                      className={`${styles.day} ${
                        selectedDate === iso ? styles.selectedDay : ''
                      }`}
                      onClick={() => setSelectedDate(iso)}
                    >
                      {Number(iso.slice(-2))}
                    </button>
                  ) : (
                    <span key={`empty-${index}`} className={styles.emptyDay} aria-hidden="true" />
                  ),
                )}
              </div>
            </div>
            </section>
            <aside className={styles.attendanceDetails}>
              <div className={styles.detailsHeading}>
                <div>
                  <p className={styles.detailsEyebrow}>Attendance details</p>
                  <h2>{formatDate(selectedDate)}</h2>
                </div>
                <CalendarDays size={22} />
              </div>
              <DataStatus
                loading={employeesLoading || attendanceLoading}
                error={employeesError || attendanceError}
                label="Loading attendance details"
              />
              {!employeesLoading && !employeesError && !employee && (
                <p className={styles.noRecord}>
                  No employee profile is linked to {user?.email || 'this account'}.
                </p>
              )}
              {!employeesLoading && !attendanceLoading && !employeesError && !attendanceError && employee && (
                <>
                  <div className={styles.timeRow}>
                    <span className={styles.timeIcon}><LogIn size={18} /></span>
                    <div className={styles.timeLabel}>
                      <span>Login time</span>
                      <strong>{formatTime12h(selectedAttendance?.checkIn)}</strong>
                    </div>
                  </div>
                  <div className={styles.timeRow}>
                    <span className={styles.timeIcon}><LogOut size={18} /></span>
                    <div className={styles.timeLabel}>
                      <span>Logout time</span>
                      <strong>{formatTime12h(selectedAttendance?.checkOut)}</strong>
                    </div>
                  </div>
                  <div className={styles.dayType}>
                    <span className={styles.timeIcon}><Clock3 size={18} /></span>
                    <div className={styles.timeLabel}>
                      <span>Day type</span>
                      <Badge tone={statusMeta(attendanceStatus)?.tone || 'neutral'}>
                        {dayType}
                      </Badge>
                    </div>
                  </div>
                  {!selectedAttendance && (
                    <p className={styles.noRecord}>No attendance has been recorded for this date.</p>
                  )}
                </>
              )}
            </aside>
          </div>
        </>
      ) : showLeaves ? (
        <>
          <PageHeader
            title="Leaves"
            subtitle={`Submit a leave request for ${employeeName}.`}
            actions={
              <Button
                variant="surface"
                icon={ChevronLeft}
                onClick={() => navigate('/employee-dashboard')}
              >
                Dashboard
              </Button>
            }
          />
          <div className={styles.leavesLayout}>
            <CreateLeaveForm
              onCancel={() => navigate('/employee-dashboard')}
              onSave={handleLeaveSave}
            />
            {submittedLeave && (
              <aside className={styles.leaveNotice} aria-labelledby="leave-notice-title">
                <header className={styles.leaveNoticeHeader}>
                  <span className={styles.leaveNoticeIcon} aria-hidden="true">
                    <CalendarCheck size={18} />
                  </span>
                  <div className={styles.leaveNoticeTitle}>
                    <p className={styles.leaveNoticeEyebrow}>Request submitted</p>
                    <h2 id="leave-notice-title">Leave request</h2>
                  </div>
                </header>
                <div className={styles.leaveNoticeDetails}>
                  <div className={styles.leaveNoticeField}>
                    <span>Request for</span>
                    <strong>{submittedLeave.leave_type}</strong>
                  </div>
                  <div className={styles.leaveNoticeField}>
                    <span>Date</span>
                    <strong>
                      {formatDate(submittedLeave.leave_date)}
                      {submittedLeave.end_date &&
                        ` – ${formatDate(submittedLeave.end_date)}`}
                    </strong>
                  </div>
                  <div className={styles.leaveNoticeField}>
                    <span>Status</span>
                    <Badge tone="warning">Pending</Badge>
                  </div>
                </div>
              </aside>
            )}
          </div>
        </>
      ) : (
        <>
          <PageHeader
            title={`Welcome, ${employeeName}.`}
            subtitle="Your profile and employee services."
          />
          <div className={styles.dashboard}>
            <section className={styles.tileGrid} aria-label="Employee services">
              {DASHBOARD_ITEMS.map(({ label, icon: Icon, action }) => (
                <button
                  key={label}
                  type="button"
                  className={styles.tile}
                  onClick={
                    action === 'calendar'
                      ? openAttendanceCalendar
                      : action === 'leaves'
                        ? openLeavesForm
                        : showUnderProgress
                  }
                >
                  <span className={styles.tileIcon}>
                    <Icon size={20} strokeWidth={2} />
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </section>
          </div>
        </>
      )}
      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeDashboardPage
