import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Bell,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  ListTodo,
  Plus,
  Receipt,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useHolidays } from '../../hooks/useHolidays.js'
import { useEmployeeAttendance } from '../../hooks/useAttendance.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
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
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import ManualCheckButton from '../../components/attendance/ManualCheckButton/ManualCheckButton.jsx'
import CreateLeaveForm from '../../components/leaves/CreateLeaveForm/CreateLeaveForm.jsx'
import { CALENDAR_STATUSES, ATTENDED, HOLIDAY } from '../../constants/attendance.js'
import {
  attendanceDayPill,
  attendanceMonthRange,
  buildLeaveRequestIndex,
  isPermission,
  isSundayISO,
  manualReason,
  clampMonth,
  resolveAttendanceCell,
  shiftMonthKey,
} from '../../utils/attendanceStatus.js'
import { formatDate, formatDuration, formatTime12h, minutesBetween, timestampToISODate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import heading from '../../styles/headingFilter.module.css'
import phone from '../../styles/phoneList.module.css'
import styles from './EmployeeDashboardPage.module.css'

const DASHBOARD_ITEMS = [
  { label: 'Payslips', icon: BriefcaseBusiness },
  { label: 'Attendance', icon: CalendarCheck, action: 'calendar' },
  { label: 'Movement Register', icon: ArrowLeftRight, action: 'movement' },
  { label: 'Projects', icon: FolderKanban, action: 'projects' },
  { label: 'Tasks', icon: ListTodo, action: 'tasks' },
  { label: 'Reimbursements', icon: Receipt, action: 'reimbursement' },
  { label: 'Leaves', icon: CalendarDays, action: 'leaves' },
  { label: 'Task Calendar', icon: CalendarRange, action: 'task-calendar' },
  { label: 'Task Report', icon: ChartColumn, action: 'task-report' },
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const isAccepted = (request) => ['approved', 'accepted'].includes(request.status)

function leaveStatus(request) {
  if (isAccepted(request)) return { label: 'Approved', tone: 'success' }
  const label = request.status.charAt(0).toUpperCase() + request.status.slice(1)
  if (request.status === 'pending') return { label, tone: 'warning' }
  return { label, tone: request.status === 'rejected' ? 'danger' : 'neutral' }
}

const canWithdrawLeave = (request, today) =>
  request.status === 'pending' ||
  (isAccepted(request) && Boolean(request.leaveDate && request.leaveDate > today))

const leaveDates = (request) =>
  request.endDate && request.endDate !== request.leaveDate
    ? `${formatDate(request.leaveDate)} – ${formatDate(request.endDate)}`
    : formatDate(request.leaveDate)

function formatLeavePeriod(req) {
  const period = String(req?.leavePeriod || '').trim().toLowerCase()
  if (period.startsWith('partial')) {
    return period.includes('second') ? 'Half day · Afternoon' : 'Half day · Morning'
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
  const [leaveRequestsReady, setLeaveRequestsReady] = useState(false)
  const [leaveRequestsError, setLeaveRequestsError] = useState('')
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('all')
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('all')
  const [applyLeaveOpen, setApplyLeaveOpen] = useState(false)
  const [withdrawingId, setWithdrawingId] = useState('')
  const [confirmWithdraw, setConfirmWithdraw] = useState(null)
  const [selectedDate, setSelectedDate] = useState(toISODate)
  const [pickedMonth, setPickedMonth] = useState(() => toISODate().slice(0, 7))
  const clearToast = useCallback(() => setToast(''), [])
  const showCalendar = pathname === '/employee-dashboard/attendance'
  const { holidayByDate, loading: holidaysLoading, error: holidaysError } = useHolidays(showCalendar)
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
      setLeaveRequestsReady(true)
      setLeaveRequestsError('')
    } catch (error) {
      setLeaveRequestsError(dbErrorMessage(error))
    } finally {
      if (showSpinner) setLeaveRequestsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!showLeaves && !showCalendar) return undefined

    const initialRefresh = setTimeout(() => refreshLeaveRequests(true), 0)
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refreshLeaveRequests(false)
    }, 60_000)
    const onFocus = () => refreshLeaveRequests(false)
    window.addEventListener('focus', onFocus)
    return () => {
      clearTimeout(initialRefresh)
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [refreshLeaveRequests, showCalendar, showLeaves])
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

  // The leave API only returns the signed-in employee's requests and omits their id.
  const leaveByEmpDate = useMemo(
    () =>
      buildLeaveRequestIndex(
        employeeLeaveRequests.map((req) => ({ ...req, employeeId: employee?.id })),
      ),
    [employeeLeaveRequests, employee?.id],
  )
  const leavesUnavailable = !leaveRequestsReady && Boolean(leaveRequestsError)
  const absencesUnknown = leavesUnavailable || Boolean(holidaysError)
  const calendarLoading =
    employeesLoading ||
    attendanceLoading ||
    holidaysLoading ||
    (Boolean(employee) && !leaveRequestsReady && !leaveRequestsError)

  /** Same day rules as the admin calendar (leave, permission, week off, absent). */
  const resolveDay = (iso) => {
    const key = `${employee?.id}_${iso}`
    const resolved = resolveAttendanceCell(employee, iso, {
      holiday: holidayByDate.get(iso),
      record: attendanceByDate.get(iso) || null,
      leaveRequest: leaveByEmpDate.get(key) || null,
      today: todayIso,
    })
    // Incomplete calendars cannot establish absence.
    if (absencesUnknown && resolved.summaryStatus === 'absent') {
      return { ...resolved, label: '', title: 'No attendance recorded for this date.', summaryStatus: null }
    }
    return resolved
  }
  const selectedResolved = resolveDay(selectedDate)
  const selectedPill = attendanceDayPill(selectedResolved)

  const monthRange = attendanceMonthRange(employee, todayIso, [
    ...[...leaveByEmpDate.keys()].map((key) => key.slice(`${employee?.id}_`.length)),
    ...attendanceByDate.keys(),
    ...holidayByDate.keys(),
  ])
  const calendarMonth = clampMonth(pickedMonth, monthRange)
  const calendarTitle = new Date(`${calendarMonth}-01T00:00:00`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const [calendarYear, calendarMonthNumber] = calendarMonth.split('-').map(Number)
  const calendarDays = [
    ...Array.from({ length: new Date(calendarYear, calendarMonthNumber - 1, 1).getDay() }, () => null),
    ...Array.from({ length: new Date(calendarYear, calendarMonthNumber, 0).getDate() }, (_, index) =>
      toISODate(new Date(calendarYear, calendarMonthNumber - 1, index + 1)),
    ),
  ]

  // Totals for the month on screen, counted from the same day statuses the calendar shows.
  const monthCounts = { present: 0, 'on-duty': 0, late: 0, 'half-day': 0, leave: 0, absent: 0, permission: 0 }
  let workedMinutes = null
  // Leave planned for later days is counted as leave, but does not lower the rate yet.
  let attendedDays = 0
  let countedDays = 0
  calendarDays.filter(Boolean).forEach((iso) => {
    const resolved = resolveDay(iso)
    const status = resolved.summaryStatus || (resolved.label === 'LV' ? 'leave' : null)
    if (status) monthCounts[status] += 1
    if (
      isPermission(leaveByEmpDate.get(`${employee?.id}_${iso}`)) &&
      (status || resolved.label === 'PM')
    ) {
      monthCounts.permission += 1
    }
    if (status && iso <= todayIso && !resolved.holidayName) {
      countedDays += 1
      if (ATTENDED.includes(status)) attendedDays += 1
    }
    const minutes = attendanceByDate.get(iso)?.minutes
    if (minutes != null) workedMinutes = (workedMinutes || 0) + minutes
  })
  const monthStats = [
    {
      label: 'Attendance rate',
      value: absencesUnknown || !countedDays ? '—' : `${Math.round((attendedDays / countedDays) * 100)}%`,
      tone: 'primary',
    },
    { label: 'Worked hours', value: formatDuration(workedMinutes), tone: 'primary' },
    { label: 'Present', value: monthCounts.present, tone: 'success' },
    { label: 'On duty', value: monthCounts['on-duty'], tone: 'teal' },
    { label: 'Late', value: monthCounts.late, tone: 'warning' },
    { label: 'Half day', value: monthCounts['half-day'], tone: 'info' },
    { label: 'On leave', value: leavesUnavailable ? '—' : monthCounts.leave, tone: 'purple' },
    { label: 'Permission', value: leavesUnavailable ? '—' : monthCounts.permission, tone: 'info' },
    { label: 'Absent', value: absencesUnknown ? '—' : monthCounts.absent, tone: 'danger' },
  ]

  const moveMonth = (amount) => {
    const month = shiftMonthKey(calendarMonth, amount)
    setPickedMonth(month)
    setSelectedDate(month === todayIso.slice(0, 7) ? todayIso : `${month}-01`)
  }

  const openAttendanceCalendar = () => {
    const today = toISODate()
    setSelectedDate(today)
    setPickedMonth(today.slice(0, 7))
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

  const leaveTypeOptions = useMemo(() => {
    const types = [
      ...new Set(sortedLeaveRequests.map((r) => String(r.leaveType || '').trim()).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b))
    return [{ value: 'all', label: 'All types' }, ...types.map((t) => ({ value: t, label: t }))]
  }, [sortedLeaveRequests])

  const leaveStatusOptions = [
    { value: 'all', label: 'All statuses' },
    { value: 'pending', label: 'Pending', tone: 'warning' },
    { value: 'approved', label: 'Approved', tone: 'success' },
    { value: 'rejected', label: 'Rejected', tone: 'danger' },
  ]

  const visibleLeaveRequests = useMemo(() => {
    return sortedLeaveRequests.filter((req) => {
      if (leaveTypeFilter !== 'all' && String(req.leaveType || '').trim() !== leaveTypeFilter) {
        return false
      }
      if (leaveStatusFilter === 'all') return true
      if (leaveStatusFilter === 'approved') {
        return req.status === 'approved' || req.status === 'accepted'
      }
      return req.status === leaveStatusFilter
    })
  }, [sortedLeaveRequests, leaveTypeFilter, leaveStatusFilter])

  // The open request is in the address, so the phone's Back button returns to the list.
  const [openedLeaveId, setOpenedLeaveId] = useOpenedId('request')
  const openedLeave = openedLeaveId
    ? sortedLeaveRequests.find((r) => r.id === openedLeaveId) || null
    : null

  const hasLeaveFilters = leaveTypeFilter !== 'all' || leaveStatusFilter !== 'all'

  const handleLeaveSave = async (data) => {
    if (!employee?.id) {
      throw new Error('No employee profile is linked to your account. Contact HR.')
    }
    await createLeaveRequest(data, employee?.id, employee?.name || user?.name || '')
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
          {calendarLoading || employeesError || attendanceError ? (
            <DataStatus
              loading={calendarLoading}
              error={employeesError || attendanceError}
              label="Loading attendance calendar"
            />
          ) : !employee ? (
            <p className={styles.noRecord}>
              No employee profile is linked to {user?.email || 'this account'}.
            </p>
          ) : (
            <>
              <dl
                className={styles.monthStats}
                aria-label={`Attendance totals for ${calendarTitle}`}
              >
                {monthStats.map((stat) => (
                  <div key={stat.label} className={styles.monthStat}>
                    <dt className={styles.monthStatLabel}>
                      <span className={`${styles.calDot} ${styles[`dot_${stat.tone}`]}`} />
                      {stat.label}
                    </dt>
                    <dd className={styles.monthStatValue}>{stat.value}</dd>
                  </div>
                ))}
              </dl>
              {absencesUnknown && (
                <p className={styles.leaveNoticeError} role="alert">
                  Leave or holiday details could not be loaded, so absent days are hidden.
                </p>
              )}
              <div className={styles.calHeader}>
                <div className={styles.calNav}>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => moveMonth(-1)}
                    disabled={calendarMonth <= monthRange.min}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <h3 className={styles.calMonthTitle}>
                    {calendarTitle}
                  </h3>
                  <button
                    type="button"
                    className={styles.calNavBtn}
                    onClick={() => moveMonth(1)}
                    disabled={calendarMonth >= monthRange.max}
                    aria-label="Next month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className={styles.calLegend}>
                  {CALENDAR_STATUSES.map((s) => (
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
                  const resolved = resolveDay(iso)
                  const pill = attendanceDayPill(resolved)
                  const isTodayCell = iso === todayIso
                  const isSelected = iso === selectedDate
                  return (
                    <button
                      key={iso}
                      data-sunday={isSundayISO(iso) || undefined}
                      type="button"
                      onClick={() => setSelectedDate(iso)}
                      aria-label={`${formatDate(iso)} · ${resolved.title}`}
                      title={`${formatDate(iso)}${resolved.title ? ` · ${resolved.title}` : ''}`}
                      className={`${styles.calCell} ${pill ? styles[`calTone_${pill.tone}`] : ''
                        } ${isTodayCell ? styles.calCellToday : ''} ${isSelected ? styles.calCellSelected : ''
                        }`}
                    >
                      <div className={styles.calCellTop}>
                        <span className={styles.calDayNum}>{Number(iso.slice(-2))}</span>
                        {pill && (
                          <span
                            className={`${styles.calStatusPill} ${styles[`pill_${pill.tone}`]}`}
                          >
                            {pill.label}
                          </span>
                        )}
                      </div>
                      {resolved.label === HOLIDAY.short && (
                        <span className={styles.calTimes}>{resolved.holidayName}</span>
                      )}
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
                  {selectedPill && (
                    <Badge tone={selectedPill.tone} className={styles.calSelectedBadge}>
                      {selectedPill.label}
                    </Badge>
                  )}
                </div>
                {selectedResolved.label === HOLIDAY.short ? (
                  <span className={styles.calSelectedEmpty}>{selectedResolved.holidayName}</span>
                ) : selectedAttendance ? (
                  <div className={styles.calSelectedDetails}>
                    <span className={styles.calDetailItem}>
                      In: <strong>{formatTime12h(selectedAttendance.checkIn)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Out: <strong>{formatTime12h(selectedAttendance.checkOut)}</strong>
                    </span>
                    <span className={styles.calDetailItem}>
                      Worked: <strong>{formatDuration(selectedAttendance.minutes)}</strong>
                    </span>
                    {selectedResolved.holidayName && (
                      <span className={styles.calDetailItem}>Holiday · {selectedResolved.holidayName}</span>
                    )}
                    {manualReason(selectedAttendance) && (
                      <span className={styles.calDetailItem}>
                        Reason: <strong>{manualReason(selectedAttendance)}</strong>
                      </span>
                    )}
                  </div>
                ) : selectedPill ? (
                  <div className={styles.calSelectedDetails}>
                    <span className={styles.calSelectedEmpty}>
                      {selectedResolved.summaryStatus === 'absent'
                        ? 'No attendance or leave request recorded.'
                        : selectedResolved.title}
                    </span>
                  </div>
                ) : (
                  <span className={styles.calSelectedEmpty}>
                    {selectedResolved.title || 'No attendance recorded for this date.'}
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      ) : showLeaves ? (
        <>
          <TopbarActions>
            <Button
              size="sm"
              icon={Plus}
              onClick={() => setApplyLeaveOpen(true)}
              aria-label="Apply leave"
              data-mobile-icon=""
            >
              <span>Apply leave</span>
            </Button>
          </TopbarActions>

          <section className={styles.leaveCard} aria-label="My leave requests">
            {hasLeaveFilters && (
              <div className={styles.leaveFilterBar}>
                <button
                  type="button"
                  className={styles.clearFiltersBtn}
                  onClick={() => {
                    setLeaveTypeFilter('all')
                    setLeaveStatusFilter('all')
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}

            {leaveRequestsError && (
              <p className={styles.leaveNoticeError} role="alert">
                {leaveRequestsError}
              </p>
            )}

            {leaveRequestsLoading && sortedLeaveRequests.length === 0 ? (
              <DataStatus loading rows={4} label="Loading leave requests" />
            ) : sortedLeaveRequests.length === 0 ? (
              <div className={styles.leaveEmpty}>
                <EmptyState
                  icon={CalendarDays}
                  title="No leave requests yet"
                  description="Submit a leave request to track approvals here."
                  action={
                    <Button size="sm" icon={Plus} onClick={() => setApplyLeaveOpen(true)}>
                      Apply leave
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className={styles.leaveTableWrap}>
                <table className={`${styles.leaveTable} ${phone.headOnly}`}>
                  <thead>
                    <tr>
                      <th className={styles.filterTh}>
                        <SelectInput
                          aria-label="Filter by leave type"
                          value={leaveTypeFilter}
                          onChange={(e) => setLeaveTypeFilter(e.target.value)}
                          options={leaveTypeOptions}
                          triggerLabel={leaveTypeFilter === 'all' ? 'Leave' : undefined}
                          className={`${heading.filter} ${leaveTypeFilter !== 'all' ? heading.neutral : ''}`}
                        />
                      </th>
                      <th>Dates</th>
                      <th>Reason</th>
                      <th className={styles.filterTh}>
                        <SelectInput
                          aria-label="Filter by status"
                          value={leaveStatusFilter}
                          onChange={(e) => setLeaveStatusFilter(e.target.value)}
                          options={leaveStatusOptions}
                          triggerLabel={leaveStatusFilter === 'all' ? 'Status' : undefined}
                          className={`${heading.filter} ${heading[leaveStatusOptions.find((o) => o.value === leaveStatusFilter)?.tone] || ''}`}
                        />
                      </th>
                      <th className={styles.leaveActionsCol} />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLeaveRequests.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyCell}>
                          <EmptyState
                            icon={CalendarDays}
                            title="No matching leave requests"
                            description="Try clearing your column filters."
                          />
                        </td>
                      </tr>
                    ) : (
                      visibleLeaveRequests.map((request) => {
                      const status = leaveStatus(request)
                      const canWithdraw = canWithdrawLeave(request, todayIso)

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
                              <span>{leaveDates(request)}</span>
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
                            <Badge tone={status.tone}>{status.label}</Badge>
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
                    })
                    )}
                  </tbody>
                </table>

                {/* Phones: a simple list; tapping a request opens its details. */}
                <div className={phone.list}>
                  {visibleLeaveRequests.length === 0 ? (
                    <EmptyState
                      icon={CalendarDays}
                      title="No matching leave requests"
                      description="Try clearing the filters."
                    />
                  ) : (
                    visibleLeaveRequests.map((request) => {
                      const status = leaveStatus(request)
                      return (
                        <button
                          key={request.id}
                          type="button"
                          className={phone.row}
                          onClick={() => setOpenedLeaveId(request.id)}
                        >
                          <span className={phone.main}>
                            <span className={phone.name}>{request.leaveType}</span>
                            <span className={phone.sub}>{leaveDates(request)}</span>
                            <span className={phone.sub}>{formatLeavePeriod(request)}</span>
                          </span>
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </section>

          <Modal
            open={Boolean(openedLeave)}
            onClose={() => setOpenedLeaveId('')}
            title="Leave details"
            width={420}
            mobilePage
            footer={
              openedLeave && canWithdrawLeave(openedLeave, todayIso) ? (
                <div className={phone.footer}>
                  <button
                    type="button"
                    className={`${phone.button} ${phone.danger}`}
                    disabled={withdrawingId === openedLeave.id}
                    onClick={() => {
                      setOpenedLeaveId('')
                      setConfirmWithdraw(openedLeave)
                    }}
                  >
                    {withdrawingId === openedLeave.id ? 'Withdrawing…' : 'Withdraw request'}
                  </button>
                </div>
              ) : null
            }
          >
            {openedLeave && (
              <div className={phone.body}>
                <div className={`${phone.card} ${phone.top}`}>
                  <div className={phone.main}>
                    <h3 className={phone.title}>{openedLeave.leaveType}</h3>
                    <span className={phone.sub}>{formatLeavePeriod(openedLeave)}</span>
                  </div>
                  <Badge tone={leaveStatus(openedLeave).tone}>
                    {leaveStatus(openedLeave).label}
                  </Badge>
                </div>
                <dl className={`${phone.card} ${phone.facts}`}>
                  <div>
                    <dt>Dates</dt>
                    <dd>{leaveDates(openedLeave)}</dd>
                  </div>
                  {openedLeave.createdAt > 0 && (
                    <div>
                      <dt>Requested on</dt>
                      <dd>{formatDate(timestampToISODate(openedLeave.createdAt))}</dd>
                    </div>
                  )}
                </dl>
                {openedLeave.reason && (
                  <div className={`${phone.card} ${phone.note}`}>
                    <span>Reason</span>
                    <p>{openedLeave.reason}</p>
                  </div>
                )}
              </div>
            )}
          </Modal>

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
                            navigate(`/employee-dashboard/tasks/list?task=${task.id}`)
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
              {employee && (
                <ManualCheckButton employeeId={employee.id} className={styles.tile}>
                  {(label) => (
                    <>
                      <span className={styles.tileIcon}>
                        <Clock size={20} strokeWidth={2} />
                      </span>
                      <span>{label}</span>
                    </>
                  )}
                </ManualCheckButton>
              )}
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
                              ? () => navigate('/employee-dashboard/tasks/list')
                              : action === 'reimbursement'
                                ? () => navigate('/employee-dashboard/reimbursement')
                                : action === 'task-calendar'
                                  ? () => navigate('/employee-dashboard/tasks')
                                  : action === 'task-report'
                                    ? () => navigate('/employee-dashboard/tasks/report')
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
