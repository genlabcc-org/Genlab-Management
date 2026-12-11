import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Bell,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  ListTodo,
  Plus,
  Receipt,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import { useEmployeeTaskNotifications } from '../../hooks/useEmployeeTaskNotifications.js'
import {
  createLeaveRequest,
  getMyLeaveRequests,
  withdrawMyLeaveRequest,
} from '../../services/db/leaveRequestsService.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import CreateLeaveForm from '../../components/leaves/CreateLeaveForm/CreateLeaveForm.jsx'
import { ATTENDANCE_STATUSES, statusMeta } from '../../constants/attendance.js'
import { formatDate, formatDuration, formatTime12h, minutesBetween, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import styles from './EmployeeDashboardPage.module.css'

const DASHBOARD_ITEMS = [
  { label: 'Payslips', icon: BriefcaseBusiness },
  { label: 'Attendance', icon: CalendarCheck, action: 'calendar' },
  { label: 'Movement Register', icon: ArrowLeftRight, action: 'movement' },
  { label: 'Projects', icon: FolderKanban, action: 'projects' },
  { label: 'Tasks', icon: ListTodo, action: 'tasks' },
  { label: 'Reimbursements', icon: Receipt, action: 'reimbursement' },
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

function formatLeavePeriod(req) {
  const period = String(req?.leavePeriod || '').trim().toLowerCase()
  if (period === 'partial') {
    return req.partialSession === 'second-half' ? 'Half day · Afternoon' : 'Half day · Morning'
  }
  if (req?.leaveDate && req?.endDate && req.endDate !== req.leaveDate) {
    const start = new Date(`${req.leaveDate}T00:00:00`)
    const end = new Date(`${req.endDate}T00:00:00`)
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start) {
      const days = Math.round((end - start) / 86400000) + 1
      return `${days} ${days === 1 ? 'day' : 'days'}`
    }
    return 'Multiple days'
  }
  return 'Full day'
}

function EmployeeDashboardPage() {
  const { user } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError } = useEmployees()
  const { unreadTasks, unreadCount, markTaskSeen, markAllSeen } = useEmployeeTaskNotifications()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [toast, setToast] = useState('')
  const [employeeLeaveRequests, setEmployeeLeaveRequests] = useState([])
  const [leaveRequestsLoading, setLeaveRequestsLoading] = useState(false)
  const [leaveRequestsError, setLeaveRequestsError] = useState('')
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('all')
  const [applyLeaveOpen, setApplyLeaveOpen] = useState(false)
  const [withdrawingId, setWithdrawingId] = useState('')
  const [confirmWithdraw, setConfirmWithdraw] = useState(null)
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
  const refreshLeaveRequests = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLeaveRequestsLoading(true)
    try {
      setEmployeeLeaveRequests(await getMyLeaveRequests())
      setLeaveRequestsError('')
    } catch (error) {
      setLeaveRequestsError(dbErrorMessage(error))
    } finally {
      if (showSpinner) setLeaveRequestsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!showLeaves) return undefined

    const initialRefresh = setTimeout(() => refreshLeaveRequests(true), 0)
    const interval = setInterval(() => refreshLeaveRequests(false), 15000)
    const onFocus = () => refreshLeaveRequests(false)
    window.addEventListener('focus', onFocus)
    return () => {
      clearTimeout(initialRefresh)
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [refreshLeaveRequests, showLeaves])
  const {
    records: attendanceRecords,
    loading: attendanceLoading,
    error: attendanceError,
  } = useEmployeeAttendance(employee?.id)
  const todayIso = toISODate()
  const attendanceByDate = useMemo(() => {
    const map = new Map()
    attendanceRecords.forEach((rec) => {
      if (rec.date && rec.status) {
        map.set(rec.date, { ...rec, minutes: minutesBetween(rec.checkIn, rec.checkOut) })
      }
    })
    return map
  }, [attendanceRecords])
  const selectedAttendance = attendanceByDate.get(selectedDate) || null

  const jumpToToday = () => {
    const now = new Date()
    setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelectedDate(todayIso)
  }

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

  const sortedLeaveRequests = useMemo(() => {
    return [...employeeLeaveRequests].sort((a, b) => {
      const aPending = a.status === 'pending' ? 0 : 1
      const bPending = b.status === 'pending' ? 0 : 1
      if (aPending !== bPending) return aPending - bPending
      return String(b.leaveDate || '').localeCompare(String(a.leaveDate || ''))
    })
  }, [employeeLeaveRequests])

  const leaveCounts = useMemo(() => {
    let pending = 0
    let approved = 0
    let rejected = 0
    employeeLeaveRequests.forEach((req) => {
      if (req.status === 'pending') pending += 1
      else if (req.status === 'approved' || req.status === 'accepted') approved += 1
      else if (req.status === 'rejected') rejected += 1
    })
    return { all: employeeLeaveRequests.length, pending, approved, rejected }
  }, [employeeLeaveRequests])

  const visibleLeaveRequests = useMemo(() => {
    if (leaveStatusFilter === 'all') return sortedLeaveRequests
    return sortedLeaveRequests.filter((req) => {
      if (leaveStatusFilter === 'approved') {
        return req.status === 'approved' || req.status === 'accepted'
      }
      return req.status === leaveStatusFilter
    })
  }, [sortedLeaveRequests, leaveStatusFilter])

  const handleLeaveSave = async (data) => {
    if (!employee?.id) {
      throw new Error('No employee profile is linked to your account. Contact HR.')
    }
    await createLeaveRequest(data, employee?.id)
    await refreshLeaveRequests()
    setApplyLeaveOpen(false)
    setToast('Leave request submitted.')
  }

  const handleWithdrawLeave = async () => {
    if (!confirmWithdraw || withdrawingId) return
    const target = confirmWithdraw
    setWithdrawingId(target.id)
    try {
      await withdrawMyLeaveRequest(target.id)
      await refreshLeaveRequests()
      setToast(`Withdrew ${target.leaveType} request.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setWithdrawingId('')
    }
  }

  return (
    <div className={`${styles.page} ${showCalendar ? styles.attendancePage : ''}`}>
      {showCalendar ? (
        <section className={styles.calCard} aria-label="Attendance calendar">
          {employeesLoading || attendanceLoading || employeesError || attendanceError ? (
            <DataStatus
              loading={employeesLoading || attendanceLoading}
              error={employeesError || attendanceError}
              label="Loading attendance calendar"
            />
          ) : !employee ? (
            <p className={styles.noRecord}>
              No employee profile is linked to {user?.email || 'this account'}.
            </p>
          ) : (
            <>
              <div className={styles.calHeader}>
                <div className={styles.calNav}>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => moveMonth(-1)}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <h3 className={styles.calMonthTitle}>
                    {visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </h3>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => moveMonth(1)}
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
                {WEEKDAYS.map((day) => (
                  <span key={day} className={styles.calWeekday}>
                    {day}
                  </span>
                ))}
              </div>

              <div className={styles.calGrid}>
                {calendarDays.map((iso, index) => {
                  if (!iso) return <div key={`empty-${index}`} className={styles.calCellEmpty} />
                  const rec = attendanceByDate.get(iso) || null
                  const meta = rec ? statusMeta(rec.status) : null
                  const isTodayCell = iso === todayIso
                  const isSelected = iso === selectedDate
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedDate(iso)}
                      className={`${styles.calCell} ${meta ? styles[`calTone_${meta.tone}`] : ''
                        } ${isTodayCell ? styles.calCellToday : ''} ${isSelected ? styles.calCellSelected : ''
                        }`}
                    >
                      <div className={styles.calCellTop}>
                        <span className={styles.calDayNum}>{Number(iso.slice(-2))}</span>
                        {meta && (
                          <span
                            className={`${styles.calStatusPill} ${styles[`pill_${meta.tone}`]}`}
                          >
                            {meta.label}
                          </span>
                        )}
                      </div>
                      {rec && (rec.checkIn || rec.checkOut) && (
                        <div className={styles.calTimes}>
                          <span>
                            {rec.checkIn ? formatTime12h(rec.checkIn) : '—'}
                            {rec.checkOut ? ` – ${formatTime12h(rec.checkOut)}` : ''}
                          </span>
                          {rec.minutes > 0 && (
                            <span className={styles.calDuration}>
                              {formatDuration(rec.minutes)}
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
                  <strong>{formatDate(selectedDate, { weekday: 'long' })}</strong>
                  <span>{formatDate(selectedDate)}</span>
                </div>
                {selectedAttendance ? (
                  <div className={styles.calSelectedDetails}>
                    {statusMeta(selectedAttendance.status) && (
                      <Badge tone={statusMeta(selectedAttendance.status).tone}>
                        {statusMeta(selectedAttendance.status).label}
                      </Badge>
                    )}
                    <span className={styles.calDetailItem}>
                      In: <strong>{formatTime12h(selectedAttendance.checkIn)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Out: <strong>{formatTime12h(selectedAttendance.checkOut)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Worked: <strong>{formatDuration(selectedAttendance.minutes)}</strong>
                    </span>
                  </div>
                ) : (
                  <span className={styles.calSelectedEmpty}>
                    No attendance recorded for this date.
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      ) : showLeaves ? (
        <>
          <TopbarActions>
            <Button size="sm" icon={Plus} onClick={() => setApplyLeaveOpen(true)}>
              Apply leave
            </Button>
          </TopbarActions>

          <section className={styles.leaveCard} aria-label="My leave requests">
            <div className={styles.leaveToolbar}>
              <div className={styles.leaveTabs} role="tablist" aria-label="Filter leaves by status">
                {[
                  { value: 'all', label: 'All', count: leaveCounts.all },
                  { value: 'pending', label: 'Pending', count: leaveCounts.pending },
                  { value: 'approved', label: 'Approved', count: leaveCounts.approved },
                  { value: 'rejected', label: 'Rejected', count: leaveCounts.rejected },
                ].map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={leaveStatusFilter === tab.value}
                    className={`${styles.leaveTab} ${
                      leaveStatusFilter === tab.value ? styles.leaveTabActive : ''
                    }`}
                    onClick={() => setLeaveStatusFilter(tab.value)}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span
                        className={`${styles.leaveTabCount} ${
                          tab.value === 'pending' && leaveStatusFilter !== 'pending'
                            ? styles.leaveTabCountAlert
                            : ''
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <span className={styles.leaveCountMeta}>
                {visibleLeaveRequests.length}{' '}
                {visibleLeaveRequests.length === 1 ? 'request' : 'requests'}
              </span>
            </div>

            {leaveRequestsError && (
              <p className={styles.leaveNoticeError} role="alert">
                {leaveRequestsError}
              </p>
            )}

            {leaveRequestsLoading && sortedLeaveRequests.length === 0 ? (
              <DataStatus loading rows={4} label="Loading leave requests" />
            ) : visibleLeaveRequests.length === 0 ? (
              <div className={styles.leaveEmpty}>
                <EmptyState
                  icon={CalendarDays}
                  title={
                    leaveStatusFilter === 'all'
                      ? 'No leave requests yet'
                      : `No ${leaveStatusFilter} leave requests`
                  }
                  description={
                    leaveStatusFilter === 'all'
                      ? 'Submit a leave request to track approvals here.'
                      : 'Switch tabs to view your other leave requests.'
                  }
                  action={
                    leaveStatusFilter === 'all' ? (
                      <Button size="sm" icon={Plus} onClick={() => setApplyLeaveOpen(true)}>
                        Apply leave
                      </Button>
                    ) : (
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() => setLeaveStatusFilter('all')}
                      >
                        Show all
                      </Button>
                    )
                  }
                />
              </div>
            ) : (
              <div className={styles.leaveTableWrap}>
                <table className={styles.leaveTable}>
                  <thead>
                    <tr>
                      <th>Leave</th>
                      <th>Dates</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th className={styles.leaveActionsCol} />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLeaveRequests.map((request) => {
                      const accepted = ['approved', 'accepted'].includes(request.status)
                      const canWithdraw =
                        request.status === 'pending' ||
                        (accepted && Boolean(request.leaveDate && request.leaveDate > todayIso))
                      const statusLabel = accepted
                        ? 'Approved'
                        : request.status.charAt(0).toUpperCase() + request.status.slice(1)
                      const statusTone =
                        request.status === 'pending'
                          ? 'warning'
                          : accepted
                            ? 'success'
                            : request.status === 'rejected'
                              ? 'danger'
                              : 'neutral'
                      const dateLabel =
                        request.endDate && request.endDate !== request.leaveDate
                          ? `${formatDate(request.leaveDate)} – ${formatDate(request.endDate)}`
                          : formatDate(request.leaveDate)

                      return (
                        <tr key={request.id}>
                          <td>
                            <div className={styles.leaveTypeCell}>
                              <span className={styles.leaveRowType}>{request.leaveType}</span>
                              <span className={styles.leaveSubMeta}>
                                {formatLeavePeriod(request)}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className={styles.leaveDateCell}>
                              <CalendarDays size={12} />
                              <span>{dateLabel}</span>
                            </span>
                          </td>
                          <td>
                            {request.reason ? (
                              <span className={styles.leaveReasonText} title={request.reason}>
                                {request.reason}
                              </span>
                            ) : (
                              <span className={styles.leaveMuted}>—</span>
                            )}
                          </td>
                          <td>
                            <Badge tone={statusTone}>{statusLabel}</Badge>
                          </td>
                          <td className={styles.leaveActionsCol}>
                            {canWithdraw ? (
                              <button
                                type="button"
                                className={styles.withdrawBtn}
                                onClick={() => setConfirmWithdraw(request)}
                                disabled={withdrawingId === request.id}
                              >
                                {withdrawingId === request.id ? 'Withdrawing…' : 'Withdraw'}
                              </button>
                            ) : (
                              <span className={styles.leaveMuted}>—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <Modal
            open={applyLeaveOpen}
            onClose={() => setApplyLeaveOpen(false)}
            title="Apply leave"
            subtitle="Fill in your leave details and reason below."
            width={620}
          >
            <CreateLeaveForm
              embedded
              onCancel={() => setApplyLeaveOpen(false)}
              onSave={handleLeaveSave}
            />
          </Modal>
        </>
      ) : (
        <>
          <PageHeader
            title={`Welcome, ${employeeName}.`}
            subtitle="Your profile and employee services."
          />
          <div className={styles.dashboard}>
            {unreadCount > 0 && (
              <section className={styles.taskNotice} aria-label="New task notifications">
                <header className={styles.taskNoticeHead}>
                  <div className={styles.taskNoticeLead}>
                    <span className={styles.taskNoticeIcon} aria-hidden="true">
                      <Bell size={15} />
                    </span>
                    <span className={styles.taskNoticeTitle}>
                      {unreadCount === 1
                        ? '1 new task assigned to you'
                        : `${unreadCount} new tasks assigned to you`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.taskNoticeClear}
                    onClick={markAllSeen}
                  >
                    Mark all read
                  </button>
                </header>
                <ul className={styles.taskNoticeList}>
                  {unreadTasks.slice(0, 4).map((task) => {
                    const due = task.dueDate || task.date || ''
                    return (
                      <li key={task.id} className={styles.taskNoticeRow}>
                        <button
                          type="button"
                          className={styles.taskNoticeItem}
                          onClick={() => {
                            markTaskSeen(task.id)
                            navigate('/employee-dashboard/tasks')
                          }}
                        >
                          <span className={styles.taskNoticeDot} aria-hidden="true" />
                          <span className={styles.taskNoticeText}>
                            <strong>{task.title || 'Untitled task'}</strong>
                            {(task.projectName || due) && (
                              <small>
                                {[task.projectName, due ? `Due ${formatDate(due)}` : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            )}
                          </span>
                          <ChevronRight size={14} className={styles.taskNoticeArrow} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {unreadCount > 4 && (
                  <button
                    type="button"
                    className={styles.taskNoticeMore}
                    onClick={() => navigate('/employee-dashboard/tasks/list')}
                  >
                    View all {unreadCount} new tasks
                  </button>
                )}
              </section>
            )}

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
                        : action === 'movement'
                          ? () => navigate('/employee-dashboard/movement')
                          : action === 'projects'
                            ? () => navigate('/employee-dashboard/projects')
                            : action === 'tasks'
                              ? () => navigate('/employee-dashboard/tasks')
                              : action === 'reimbursement'
                                ? () => navigate('/employee-dashboard/reimbursement')
                                : showUnderProgress
                  }
                >
                  {action === 'tasks' && unreadCount > 0 && (
                    <span className={styles.tileBadge} aria-label={`${unreadCount} new tasks`}>
                      {unreadCount}
                    </span>
                  )}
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
      <ConfirmDialog
        open={Boolean(confirmWithdraw)}
        onClose={() => setConfirmWithdraw(null)}
        onConfirm={handleWithdrawLeave}
        title="Withdraw leave request"
        message={
          confirmWithdraw
            ? ['approved', 'accepted'].includes(confirmWithdraw.status)
              ? `Withdraw your approved ${confirmWithdraw.leaveType} for ${formatDate(confirmWithdraw.leaveDate)}${confirmWithdraw.endDate ? ` – ${formatDate(confirmWithdraw.endDate)}` : ''}? Any pre-marked leave attendance for those dates will also be cleared.`
              : `Withdraw your ${confirmWithdraw.leaveType} request for ${formatDate(confirmWithdraw.leaveDate)}${confirmWithdraw.endDate ? ` – ${formatDate(confirmWithdraw.endDate)}` : ''}?`
            : ''
        }
        confirmLabel="Withdraw"
        variant="danger"
      />
      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeDashboardPage
