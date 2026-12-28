import { useMemo, useState } from 'react'
import { CalendarDays, Check, RotateCcw, X } from 'lucide-react'
import { updateLeaveRequestStatus } from '../../../services/db/leaveRequestsService.js'
import { clearLeaveAttendance, saveAttendance } from '../../../services/db/attendanceService.js'
import { dbErrorMessage } from '../../../utils/dbError.js'
import { formatDate, toISODate } from '../../../utils/date.js'
import { errorToast } from '../../../utils/toast.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import DataStatus from '../../common/DataStatus/DataStatus.jsx'
import EmptyState from '../../common/EmptyState/EmptyState.jsx'
import { SelectInput } from '../../common/FormField/FormField.jsx'
import styles from './LeaveRequestsCard.module.css'

const STATUS_META = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
}

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
]

function formatPeriod(period) {
  if (!period) return 'Single day'
  if (period === 'single') return 'Single day'
  if (period === 'multiple') return 'Multiple days'
  if (period.startsWith('partial')) return period.replace(/^partial/, 'Half day')
  return period
}

function expandDates(startIso, endIso) {
  if (!startIso) return []
  const end = endIso && endIso >= startIso ? endIso : startIso
  const dates = []
  const cur = new Date(`${startIso}T00:00:00`)
  const last = new Date(`${end}T00:00:00`)
  while (cur <= last && dates.length < 60) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, '0')
    const d = String(cur.getDate()).padStart(2, '0')
    dates.push(`${y}-${m}-${d}`)
    cur.setDate(cur.getDate() + 1)
  }
  return dates
}

function LeaveRequestsCard({ leaves = [], loading, error, employees = [], query = '', onNotify }) {
  const [filter, setFilter] = useState('pending') // 'pending' | 'all'
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState(null)
  const today = toISODate()

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  )

  const pendingCount = useMemo(
    () => leaves.filter((r) => r.status === 'pending').length,
    [leaves],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return leaves
      .filter((r) => {
        if (filter === 'pending' && r.status !== 'pending') return false
        if (filter === 'all' && statusFilter !== 'all' && r.status !== statusFilter) return false
        if (!q) return true
        const emp = empById.get(r.employeeId)
        return [emp?.name, emp?.code, emp?.department, r.leaveType, r.reason, r.status].some((v) =>
          String(v || '').toLowerCase().includes(q),
        )
      })
      .sort((a, b) => {
        const aPending = a.status === 'pending' ? 0 : 1
        const bPending = b.status === 'pending' ? 0 : 1
        if (aPending !== bPending) return aPending - bPending
        return Number(b.createdAt || 0) - Number(a.createdAt || 0)
      })
  }, [leaves, filter, statusFilter, query, empById])

  const handleDecision = async (req, nextStatus) => {
    setBusyId(req.id)
    try {
      await updateLeaveRequestStatus(req.id, nextStatus)
      if (nextStatus === 'approved' && req.employeeId && req.leaveDate) {
        const dates = expandDates(req.leaveDate, req.endDate)
        await Promise.all(
          dates.map((iso) =>
            saveAttendance(iso, req.employeeId, {
              status: 'leave',
              checkIn: '',
              checkOut: '',
              source: 'leave-request',
            }),
          ),
        )
      }
      const emp = empById.get(req.employeeId)
      onNotify?.(
        `${nextStatus === 'approved' ? 'Approved' : 'Rejected'} ${req.leaveType} for ${emp?.name || 'employee'}.`,
      )
    } catch (err) {
      onNotify?.(errorToast(dbErrorMessage(err)))
    }
    setBusyId(null)
  }

  const handleUndo = async (req) => {
    if (!req.leaveDate || req.leaveDate < today) return
    setBusyId(req.id)
    try {
      const wasApproved = req.status === 'approved' || req.status === 'accepted'
      await updateLeaveRequestStatus(req.id, 'pending')
      if (wasApproved && req.employeeId && req.leaveDate) {
        const dates = expandDates(req.leaveDate, req.endDate)
        await Promise.all(dates.map((iso) => clearLeaveAttendance(iso, req.employeeId)))
      }
      const emp = empById.get(req.employeeId)
      onNotify?.(`Reverted ${req.leaveType} for ${emp?.name || 'employee'} back to Pending.`)
    } catch (err) {
      onNotify?.(errorToast(dbErrorMessage(err)))
    }
    setBusyId(null)
  }

  return (
    <section className={styles.card} aria-label="Leave requests">
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="Filter leave requests">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'pending'}
            onClick={() => setFilter('pending')}
            className={`${styles.tab} ${filter === 'pending' ? styles.tabActive : ''}`}
          >
            Pending
            {pendingCount > 0 && <span className={styles.tabCount}>{pendingCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={`${styles.tab} ${filter === 'all' ? styles.tabActive : ''}`}
          >
            All ({leaves.length})
          </button>
        </div>

        <div className={styles.toolbarRight}>
          {filter === 'all' && (
            <SelectInput
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className={styles.filterSelect}
            />
          )}
          <span className={styles.countMeta}>
            {visible.length} {visible.length === 1 ? 'request' : 'requests'}
          </span>
        </div>
      </div>

      {loading || error ? (
        <DataStatus loading={loading} error={error} label="Loading leave requests" />
      ) : visible.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            icon={CalendarDays}
            title={
              query.trim()
                ? 'No matching leave requests'
                : filter === 'pending'
                  ? 'No pending leave requests'
                  : 'No leave requests yet'
            }
            description={
              query.trim()
                ? 'Try clearing your search or switching tabs.'
                : filter === 'pending'
                  ? 'New requests submitted by employees will appear here for approval.'
                  : 'Employee leave requests will appear here once submitted.'
            }
          />
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} mobile-cards`}>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Leave</th>
                <th>Dates</th>
                <th>Reason</th>
                <th>Status</th>
                <th className={styles.actionsCol} />
              </tr>
            </thead>
            <tbody>
              {visible.map((req) => {
                const emp = empById.get(req.employeeId)
                const statusInfo = STATUS_META[req.status] || STATUS_META.pending
                const dateLabel =
                  req.endDate && req.endDate !== req.leaveDate
                    ? `${formatDate(req.leaveDate)} – ${formatDate(req.endDate)}`
                    : formatDate(req.leaveDate)
                const isBusy = busyId === req.id
                const canUndo =
                  (req.status === 'approved' ||
                    req.status === 'accepted' ||
                    req.status === 'rejected') &&
                  Boolean(req.leaveDate && req.leaveDate >= today)

                return (
                  <tr key={req.id}>
                    <td>
                      <div className={styles.person}>
                        <Avatar
                          name={emp?.name || 'Employee'}
                          size="sm"
                          src={emp?.photoURL}
                          viewable={false}
                        />
                        <div className={styles.personText}>
                          <span className={styles.name}>{emp?.name || 'Unknown employee'}</span>
                          {(emp?.code || emp?.department) && (
                            <span className={styles.subMeta}>
                              {[emp.code, emp.department].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td data-label="Leave">
                      <div className={styles.leaveCell}>
                        <span className={styles.leaveType}>{req.leaveType}</span>
                        <span className={styles.subMeta}>{formatPeriod(req.leavePeriod)}</span>
                      </div>
                    </td>
                    <td data-label="Dates">
                      <span className={styles.dateCell}>
                        <CalendarDays size={12} />
                        {dateLabel}
                      </span>
                    </td>
                    <td data-label="Reason">
                      {req.reason ? (
                        <span className={styles.reason} title={req.reason}>
                          {req.reason}
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                    </td>
                    <td className={styles.actionsCol}>
                      {req.status === 'pending' ? (
                        <div className={styles.actions}>
                          <button
                            type="button"
                            className={styles.approveBtn}
                            onClick={() => handleDecision(req, 'approved')}
                            disabled={isBusy}
                          >
                            <Check size={12} strokeWidth={2.5} />
                            Approve
                          </button>
                          <button
                            type="button"
                            className={styles.rejectBtn}
                            onClick={() => handleDecision(req, 'rejected')}
                            disabled={isBusy}
                          >
                            <X size={12} strokeWidth={2.5} />
                            Reject
                          </button>
                        </div>
                      ) : canUndo ? (
                        <button
                          type="button"
                          className={styles.undoBtn}
                          onClick={() => handleUndo(req)}
                          disabled={isBusy}
                          title="Revert back to Pending"
                        >
                          <RotateCcw size={12} strokeWidth={2} />
                          {isBusy ? 'Undoing…' : 'Undo'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default LeaveRequestsCard
