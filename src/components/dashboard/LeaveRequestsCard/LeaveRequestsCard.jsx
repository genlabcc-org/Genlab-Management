import { useMemo, useState } from 'react'
import { CalendarDays, Check, X } from 'lucide-react'
import { updateLeaveRequestStatus } from '../../../services/db/leaveRequestsService.js'
import { saveAttendance } from '../../../services/db/attendanceService.js'
import { dbErrorMessage } from '../../../utils/dbError.js'
import { formatDate } from '../../../utils/date.js'
import { errorToast } from '../../../utils/toast.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import DataStatus from '../../common/DataStatus/DataStatus.jsx'
import EmptyState from '../../common/EmptyState/EmptyState.jsx'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import styles from './LeaveRequestsCard.module.css'

const STATUS_META = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
}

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

function LeaveRequestsCard({ leaves = [], loading, error, employees = [], onNotify }) {
  const [filter, setFilter] = useState('pending') // 'pending' | 'all'
  const [busyId, setBusyId] = useState(null)

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  )

  const pendingCount = useMemo(
    () => leaves.filter((r) => r.status === 'pending').length,
    [leaves],
  )

  const visible = useMemo(
    () => (filter === 'pending' ? leaves.filter((r) => r.status === 'pending') : leaves),
    [leaves, filter],
  )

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

  return (
    <section className={styles.card} aria-label="Leave requests">
      <SectionHeader
        title="Leave requests"
        subtitle={
          pendingCount > 0
            ? `${pendingCount} pending approval`
            : 'All employee leave requests are up to date'
        }
        action={
          <div className={styles.tabs} role="tablist" aria-label="Filter leave requests">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'pending'}
              onClick={() => setFilter('pending')}
              className={`${styles.tab} ${filter === 'pending' ? styles.tabActive : ''}`}
            >
              Pending ({pendingCount})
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
        }
      />

      {loading || error ? (
        <DataStatus loading={loading} error={error} label="Loading leave requests" />
      ) : visible.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            icon={CalendarDays}
            title={filter === 'pending' ? 'No pending leave requests' : 'No leave requests yet'}
            description={
              filter === 'pending'
                ? 'New requests submitted by employees will appear here for approval.'
                : 'Employee leave requests will appear here once submitted.'
            }
          />
        </div>
      ) : (
        <ul className={styles.list}>
          {visible.map((req) => {
            const emp = empById.get(req.employeeId)
            const statusInfo = STATUS_META[req.status] || STATUS_META.pending
            const dateLabel =
              req.endDate && req.endDate !== req.leaveDate
                ? `${formatDate(req.leaveDate)} – ${formatDate(req.endDate)}`
                : formatDate(req.leaveDate)
            const isBusy = busyId === req.id

            return (
              <li key={req.id} className={styles.row}>
                <div className={styles.person}>
                  <Avatar name={emp?.name || 'Employee'} size="sm" src={emp?.photoURL} />
                  <div className={styles.personText}>
                    <div className={styles.nameLine}>
                      <span className={styles.name}>{emp?.name || 'Unknown employee'}</span>
                      {emp?.code && <span className={styles.code}>{emp.code}</span>}
                      <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                    </div>
                    <p className={styles.meta}>
                      <strong>{req.leaveType}</strong> · {formatPeriod(req.leavePeriod)} · {dateLabel}
                    </p>
                    {req.reason && <p className={styles.reason}>{req.reason}</p>}
                  </div>
                </div>

                {req.status === 'pending' && (
                  <div className={styles.actions}>
                    <Button
                      size="sm"
                      icon={Check}
                      onClick={() => handleDecision(req, 'approved')}
                      disabled={isBusy}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon={X}
                      onClick={() => handleDecision(req, 'rejected')}
                      disabled={isBusy}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default LeaveRequestsCard
