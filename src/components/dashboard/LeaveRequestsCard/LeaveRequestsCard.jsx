import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, Check, ChevronRight, RotateCcw, X } from 'lucide-react'
import { updateLeaveRequestStatus } from '../../../services/db/leaveRequestsService.js'
import { clearLeaveAttendance, saveAttendance } from '../../../services/db/attendanceService.js'
import { dbErrorMessage } from '../../../utils/dbError.js'
import { formatDate, timestampToISODate, toISODate } from '../../../utils/date.js'
import { errorToast } from '../../../utils/toast.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import DataStatus from '../../common/DataStatus/DataStatus.jsx'
import EmptyState from '../../common/EmptyState/EmptyState.jsx'
import { SelectInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import heading from '../../../styles/headingFilter.module.css'
import phone from '../../../styles/phoneList.module.css'
import styles from './LeaveRequestsCard.module.css'

const STATUS_META = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
}

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...Object.entries(STATUS_META).map(([value, meta]) => ({ value, ...meta })),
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

const isMultiDay = (req) => Boolean(req.endDate && req.endDate !== req.leaveDate)

/** "30 Dec – 1 Jan 2027" */
function shortDates(req) {
  if (!req.leaveDate) return ''
  if (!isMultiDay(req)) return formatDate(req.leaveDate)
  return `${formatDate(req.leaveDate, { day: 'numeric', month: 'short' })} – ${formatDate(req.endDate)}`
}

function totalLabel(req) {
  if (String(req.leavePeriod || '').startsWith('partial')) return 'Half day'
  const days = expandDates(req.leaveDate, req.endDate).length
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

/** Approved and rejected requests can go back to Pending until the leave has started. */
const canUndoRequest = (req, today) =>
  ['approved', 'accepted', 'rejected'].includes(req.status) &&
  Boolean(req.leaveDate && req.leaveDate >= today)

function LeaveRequestsCard({ leaves = [], loading, error, employees = [], query = '', onNotify }) {
  const [filter, setFilter] = useState('all') // 'pending' | 'all'
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState(null)
  const today = toISODate()

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  )

  // The open request is in the address, so the phone's Back button returns to the list.
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('request') || ''
  const selected = selectedId ? leaves.find((r) => r.id === selectedId) || null : null
  const selectedEmp = selected ? empById.get(selected.employeeId) : null
  const closeRequest = () => setSearchParams({}, { replace: true })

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
      // Part-day leave is only a permission: the rest of the day still needs a check-in.
      const partDay = String(req.leavePeriod || '').startsWith('partial')
      if (nextStatus === 'approved' && !partDay && req.employeeId && req.leaveDate) {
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
      if (selectedId === req.id) closeRequest()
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
      if (selectedId === req.id) closeRequest()
    } catch (err) {
      onNotify?.(errorToast(dbErrorMessage(err)))
    }
    setBusyId(null)
  }

  const statusFiltered = filter === 'all' && statusFilter !== 'all'
  const statusHeading =
    filter === 'all' ? (
      <SelectInput
        aria-label="Filter by status"
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value)}
        options={STATUS_FILTER_OPTIONS}
        triggerLabel={statusFiltered ? undefined : 'Status'}
        className={`${heading.filter} ${
          statusFiltered ? heading[STATUS_META[statusFilter].tone] : ''
        }`}
      />
    ) : (
      'Status'
    )

  const emptyState = (
    <div className={styles.empty}>
      <EmptyState
        icon={CalendarDays}
        title={
          query.trim() || statusFiltered
            ? 'No matching leave requests'
            : filter === 'pending'
              ? 'No pending leave requests'
              : 'No leave requests yet'
        }
        description={
          query.trim() || statusFiltered
            ? 'Try clearing your search or choosing another status.'
            : filter === 'pending'
              ? 'New requests submitted by employees will appear here for approval.'
              : 'Employee leave requests will appear here once submitted.'
        }
      />
    </div>
  )

  return (
    <section className={styles.card} aria-label="Leave requests">
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="Filter leave requests">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={`${styles.tab} ${filter === 'all' ? styles.tabActive : ''}`}
          >
            All ({leaves.length})
          </button>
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
        </div>

        <span className={styles.countMeta}>
          {visible.length} {visible.length === 1 ? 'request' : 'requests'}
        </span>
      </div>

      {loading || error ? (
        <DataStatus loading={loading} error={error} label="Loading leave requests" />
      ) : visible.length === 0 && !statusFiltered ? (
        emptyState
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Leave</th>
                <th>Dates</th>
                <th>Reason</th>
                <th className={filter === 'all' ? styles.filterTh : undefined}>{statusHeading}</th>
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
                const canUndo = canUndoRequest(req, today)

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
                    <td>
                      <div className={styles.leaveCell}>
                        <span className={styles.leaveType}>{req.leaveType}</span>
                        <span className={styles.subMeta}>{formatPeriod(req.leavePeriod)}</span>
                      </div>
                    </td>
                    <td>
                      <span className={styles.dateCell}>
                        <CalendarDays size={12} />
                        {dateLabel}
                      </span>
                    </td>
                    <td>
                      {req.reason ? (
                        <span className={styles.reason} title={req.reason}>
                          {req.reason}
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td>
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

          {/* Phones: a simple list; tapping a request opens its details. */}
          <div className={phone.list}>
            <div className={styles.phoneHead}>
              <span>Employee</span>
              {statusHeading}
            </div>
            {visible.map((req) => {
              const emp = empById.get(req.employeeId)
              const statusInfo = STATUS_META[req.status] || STATUS_META.pending
              return (
                <button
                  key={req.id}
                  type="button"
                  className={phone.row}
                  onClick={() => setSearchParams({ request: req.id })}
                >
                  <Avatar name={emp?.name || 'Employee'} src={emp?.photoURL} viewable={false} />
                  <span className={phone.main}>
                    <span className={phone.name}>{emp?.name || 'Unknown employee'}</span>
                    <span className={phone.sub}>{req.leaveType}</span>
                    <span className={phone.sub}>{shortDates(req)}</span>
                  </span>
                  <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                  <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                </button>
              )
            })}
          </div>

          {/* The headings stay above this, so the status filter can be changed back. */}
          {visible.length === 0 && emptyState}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={closeRequest}
        title="Leave details"
        width={420}
        mobilePage
        footer={
          selected?.status === 'pending' ? (
            <div className={phone.footer}>
              <button
                type="button"
                className={`${phone.button} ${phone.danger}`}
                onClick={() => handleDecision(selected, 'rejected')}
                disabled={busyId === selected.id}
              >
                <X size={15} strokeWidth={2.5} />
                Reject
              </button>
              <button
                type="button"
                className={`${phone.button} ${phone.primary}`}
                onClick={() => handleDecision(selected, 'approved')}
                disabled={busyId === selected.id}
              >
                <Check size={15} strokeWidth={2.5} />
                Approve
              </button>
            </div>
          ) : selected && canUndoRequest(selected, today) ? (
            <div className={phone.footer}>
              <button
                type="button"
                className={phone.button}
                onClick={() => handleUndo(selected)}
                disabled={busyId === selected.id}
              >
                <RotateCcw size={15} strokeWidth={2} />
                {busyId === selected.id ? 'Undoing…' : 'Move back to Pending'}
              </button>
            </div>
          ) : null
        }
      >
        {selected && (
          <div className={phone.body}>
            <div className={`${phone.card} ${phone.top}`}>
              <Avatar
                name={selectedEmp?.name || 'Employee'}
                src={selectedEmp?.photoURL}
                size="lg"
                viewable={false}
              />
              <div className={phone.main}>
                <span className={phone.title}>{selectedEmp?.name || 'Unknown employee'}</span>
                <span className={phone.sub}>
                  {[selectedEmp?.code, selectedEmp?.department].filter(Boolean).join(' · ')}
                </span>
              </div>
              <Badge tone={(STATUS_META[selected.status] || STATUS_META.pending).tone}>
                {(STATUS_META[selected.status] || STATUS_META.pending).label}
              </Badge>
            </div>

            <dl className={`${phone.card} ${phone.tiles}`}>
              <div>
                <dt>{isMultiDay(selected) ? 'From' : 'Date'}</dt>
                <dd>{selected.leaveDate ? formatDate(selected.leaveDate) : '—'}</dd>
              </div>
              {isMultiDay(selected) && (
                <div>
                  <dt>To</dt>
                  <dd>{formatDate(selected.endDate)}</dd>
                </div>
              )}
              <div>
                <dt>Total</dt>
                <dd>{totalLabel(selected)}</dd>
              </div>
            </dl>

            <dl className={`${phone.card} ${phone.facts}`}>
              <div>
                <dt>Leave type</dt>
                <dd>{selected.leaveType}</dd>
              </div>
              <div>
                <dt>Period</dt>
                <dd>{formatPeriod(selected.leavePeriod)}</dd>
              </div>
              {selected.createdAt > 0 && (
                <div>
                  <dt>Requested on</dt>
                  <dd>{formatDate(timestampToISODate(selected.createdAt))}</dd>
                </div>
              )}
            </dl>

            {selected.reason && (
              <div className={`${phone.card} ${phone.note}`}>
                <span>Reason</span>
                <p>{selected.reason}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  )
}

export default LeaveRequestsCard
