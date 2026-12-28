import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllMovements, useEmployeeMovements } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import {
  createMovement,
  deleteMovement,
  markMovementReturned,
  updateMovement,
} from '../../services/db/movementService.js'
import { formatDate, formatDuration, formatTime12h, minutesBetween, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import {
  FormField,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import heading from '../../styles/headingFilter.module.css'
import styles from './MovementRegisterPage.module.css'

const PURPOSE_OPTIONS = [
  { value: 'Work', label: 'Work' },
  { value: 'Client Visit', label: 'Client Visit' },
  { value: 'Official Errand', label: 'Official Errand' },
  { value: 'Break', label: 'Break' },
  { value: 'Lunch', label: 'Lunch' },
  { value: 'Personal', label: 'Personal' },
  { value: 'Other', label: 'Other' },
]

const WORK_PURPOSES = new Set(['Work', 'Client Visit', 'Official Errand'])

const purposeTone = (purpose) => {
  if (purpose === 'Work' || purpose === 'Client Visit') return 'info'
  if (purpose === 'Official Errand') return 'purple'
  if (purpose === 'Break' || purpose === 'Lunch') return 'warning'
  return 'neutral'
}

const PURPOSE_FILTER_OPTIONS = [
  { value: 'all', label: 'All purposes' },
  ...PURPOSE_OPTIONS.map((opt) => ({ ...opt, tone: purposeTone(opt.value) })),
]

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'out', label: 'Out', tone: 'warning' },
  { value: 'returned', label: 'Returned', tone: 'success' },
]

const currentTime24 = () => {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

const emptyForm = (employeeId = '') => ({
  employeeId,
  purpose: 'Work',
  destination: '',
  reason: '',
  date: toISODate(),
  outTime: currentTime24(),
  returnTime: '',
})

function computeDurationLabel(entry, todayIso, nowTime24) {
  if (!entry.outTime) return '—'
  if (entry.status === 'returned' && entry.returnTime) {
    const mins = minutesBetween(entry.outTime, entry.returnTime)
    return mins > 0 ? formatDuration(mins) : '< 1m'
  }
  if (entry.status === 'out' && entry.date === todayIso) {
    const mins = minutesBetween(entry.outTime, nowTime24)
    return mins > 0 ? `${formatDuration(mins)} elapsed` : 'Just left'
  }
  return 'Not returned'
}

function MovementRegisterPage() {
  const { user, isEmployeeRole } = useAuth()
  const { employees, loading: empLoading, error: empError } = useEmployees()
  const { organizations } = useOrganizations()

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) => String(e.email || '').trim().toLowerCase() === email)
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    return nameKey
      ? employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
      : null
  }, [employees, user?.email, user?.name])

  const adminFeed = useAllMovements()
  const empFeed = useEmployeeMovements(isEmployeeRole ? me?.id || '' : '')

  const rawMovements = isEmployeeRole ? empFeed.movements : adminFeed.movements
  const loading = empLoading || (isEmployeeRole ? empFeed.loading : adminFeed.loading)
  const error = empError || (isEmployeeRole ? empFeed.error : adminFeed.error)

  const today = toISODate()
  const [nowTime, setNowTime] = useState(currentTime24)

  useEffect(() => {
    const timer = window.setInterval(() => setNowTime(currentTime24()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const [scope, setScope] = useState('all') // 'all' | 'today' | 'out'
  const [purposeFilter, setPurposeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [employeeFilter, setEmployeeFilter] = useState('all')
  const [orgFilter, setOrgFilter] = useState('all')
  const [dateFilter, setDateFilter] = useState('')
  const [query, setQuery] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  // The open entry is part of the address, so the phone's Back button returns to the list.
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedEntryId = searchParams.get('entry') || ''
  const openEntry = (id) => setSearchParams({ entry: id })
  const closeEntry = () => setSearchParams({}, { replace: true })
  const [form, setForm] = useState(() => emptyForm(''))
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [returningId, setReturningId] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status !== 'Inactive')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [employees],
  )

  const organizationFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All organizations' },
      ...organizations.map((org) => ({ value: org.id, label: org.name })),
    ],
    [organizations],
  )

  const recordMatchesOrg = useCallback(
    (emp, targetOrgId) => {
      if (!emp || targetOrgId === 'all') return true
      const orgObj = organizations.find((o) => o.id === targetOrgId)
      if (emp.organizationId && emp.organizationId === targetOrgId) return true
      if (
        orgObj?.name &&
        String(emp.organization || emp.company || '')
          .trim()
          .toLowerCase() === orgObj.name.trim().toLowerCase()
      ) {
        return true
      }
      return false
    },
    [organizations],
  )

  const employeeFilterOptions = useMemo(() => {
    const pool =
      orgFilter === 'all'
        ? employees
        : employees.filter((e) => recordMatchesOrg(e, orgFilter))
    return [
      { value: 'all', label: 'All employees' },
      ...pool
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((e) => ({
          value: e.id,
          label: e.name,
          sublabel: [e.code, e.department].filter(Boolean).join(' · '),
          avatar: e.photoURL || '',
          avatarName: e.name,
        })),
    ]
  }, [employees, orgFilter, recordMatchesOrg])

  const employeeSelectOptions = useMemo(
    () =>
      activeEmployees.map((e) => ({
        value: e.id,
        label: e.name,
        sublabel: [e.code, e.department].filter(Boolean).join(' · '),
        avatar: e.photoURL || '',
        avatarName: e.name,
      })),
    [activeEmployees],
  )

  const enriched = useMemo(
    () =>
      rawMovements.map((m) => {
        const emp = m.employeeId ? employeeById[m.employeeId] : null
        return {
          ...m,
          employee: emp,
          employeeName: emp?.name || m.employeeName || 'Employee',
          employeeCode: emp?.code || m.employeeCode || '',
          department: emp?.department || m.department || '',
          photoURL: emp?.photoURL || '',
        }
      }),
    [rawMovements, employeeById],
  )

  const myActiveOut = useMemo(
    () => (isEmployeeRole ? enriched.filter((m) => m.status === 'out') : []),
    [isEmployeeRole, enriched],
  )

  const selectedEntry = useMemo(
    () => (selectedEntryId ? enriched.find((m) => m.id === selectedEntryId) || null : null),
    [enriched, selectedEntryId],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return enriched.filter((m) => {
      if (scope === 'today' && m.date !== today) return false
      if (scope === 'out' && m.status !== 'out') return false
      if (scope === 'all' && dateFilter && m.date !== dateFilter) return false
      if (purposeFilter !== 'all' && m.purpose !== purposeFilter) return false
      if (scope !== 'out' && statusFilter !== 'all' && m.status !== statusFilter) return false
      if (!isEmployeeRole && employeeFilter !== 'all' && m.employeeId !== employeeFilter) {
        return false
      }
      if (!isEmployeeRole && orgFilter !== 'all' && !recordMatchesOrg(m.employee, orgFilter)) {
        return false
      }
      if (!q) return true
      return [
        m.employeeName,
        m.employeeCode,
        m.department,
        m.purpose,
        m.destination,
        m.reason,
        m.date,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [
    enriched,
    scope,
    today,
    dateFilter,
    purposeFilter,
    statusFilter,
    isEmployeeRole,
    employeeFilter,
    orgFilter,
    recordMatchesOrg,
    query,
  ])

  const stats = useMemo(() => {
    const outNow = enriched.filter((m) => m.status === 'out').length
    const returnedCount = filtered.filter((m) => m.status === 'returned').length
    const workCount = filtered.filter((m) => WORK_PURPOSES.has(m.purpose)).length
    const totalMinutes = filtered.reduce((sum, m) => {
      if (!m.outTime) return sum
      if (m.status === 'returned' && m.returnTime) {
        return sum + Math.max(0, minutesBetween(m.outTime, m.returnTime))
      }
      if (m.status === 'out' && m.date === today) {
        return sum + Math.max(0, minutesBetween(m.outTime, nowTime))
      }
      return sum
    }, 0)
    return {
      outNow,
      returnedCount,
      workCount,
      totalDuration: totalMinutes > 0 ? formatDuration(totalMinutes) : '0m',
    }
  }, [enriched, filtered, today, nowTime])

  const hasExtraFilters =
    purposeFilter !== 'all' ||
    (scope !== 'out' && statusFilter !== 'all') ||
    (!isEmployeeRole && employeeFilter !== 'all') ||
    (!isEmployeeRole && orgFilter !== 'all') ||
    (scope === 'all' && Boolean(dateFilter))

  const clearFilters = () => {
    setPurposeFilter('all')
    setStatusFilter('all')
    setEmployeeFilter('all')
    setOrgFilter('all')
    setDateFilter('')
  }

  const openCreate = () => {
    setEditingId('')
    setForm(emptyForm(isEmployeeRole ? me?.id || '' : ''))
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (entry) => {
    setEditingId(entry.id)
    setForm({
      employeeId: entry.employeeId || '',
      purpose: entry.purpose || 'Work',
      destination: entry.destination || '',
      reason: entry.reason || '',
      date: entry.date || today,
      outTime: entry.outTime || '',
      returnTime: entry.returnTime || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const targetEmpId = isEmployeeRole ? me?.id || '' : form.employeeId
    if (!targetEmpId) {
      setFormError(
        isEmployeeRole
          ? 'No employee profile is linked to your account. Please contact HR.'
          : 'Please select an employee.',
      )
      return
    }
    if (!form.date) {
      setFormError('Date is required.')
      return
    }
    if (!form.outTime) {
      setFormError('Out time is required.')
      return
    }
    if (!form.reason.trim() && !form.destination.trim()) {
      setFormError('Please enter a destination or reason.')
      return
    }
    if (form.returnTime && form.returnTime < form.outTime) {
      setFormError('Return time must be after out time.')
      return
    }

    const emp = employeeById[targetEmpId] || (isEmployeeRole ? me : null)
    const payload = {
      employeeId: targetEmpId,
      employeeName: emp?.name || user?.name || '',
      employeeCode: emp?.code || '',
      department: emp?.department || '',
      date: form.date,
      outTime: form.outTime,
      returnTime: form.returnTime || '',
      purpose: form.purpose || 'Work',
      destination: form.destination.trim(),
      reason: form.reason.trim(),
      createdByRole: isEmployeeRole ? 'employee' : 'admin',
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateMovement(editingId, payload)
        setToast('Updated movement entry.')
      } else {
        await createMovement(payload)
        setToast(
          payload.returnTime
            ? 'Logged completed movement entry.'
            : 'Logged going out — click Mark Returned when back.',
        )
      }
      setModalOpen(false)
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleMarkReturned = async (entry) => {
    if (returningId || entry.status === 'returned') return
    setReturningId(entry.id)
    try {
      const timeNow = currentTime24()
      await markMovementReturned(entry.id, timeNow)
      setToast(`Marked ${isEmployeeRole ? 'you' : entry.employeeName} returned at ${formatTime12h(timeNow)}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setReturningId('')
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteMovement(confirmDelete.id)
      if (selectedEntryId === confirmDelete.id) closeEntry()
      setToast('Deleted movement entry.')
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const emptyTitle =
    scope === 'out'
      ? 'Nobody is currently out'
      : scope === 'today'
        ? 'No movements logged today'
        : 'No matching movement entries'

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder={
            isEmployeeRole
              ? 'Search purpose, destination, or note…'
              : 'Search employee, purpose, or place…'
          }
          label="Search movement register"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button
          icon={Plus}
          onClick={openCreate}
          aria-label={isEmployeeRole ? 'Log movement' : 'Log entry'}
          data-mobile-icon=""
        >
          <span>{isEmployeeRole ? 'Log movement' : 'Log entry'}</span>
        </Button>
      </TopbarActions>

      {isEmployeeRole && myActiveOut.length > 0 && (
        <section className={styles.activeBanner} aria-label="Active movement status">
          {myActiveOut.map((entry) => (
            <div key={entry.id} className={styles.activeBannerRow}>
              <div className={styles.activeBannerInfo}>
                <span className={styles.pulseDot} aria-hidden="true" />
                <div className={styles.activeBannerText}>
                  <span className={styles.activeBannerTitle}>
                    Currently out · {entry.purpose}
                    {entry.destination ? ` — ${entry.destination}` : ''}
                  </span>
                  <span className={styles.activeBannerMeta}>
                    {[
                      entry.outTime ? `Left at ${formatTime12h(entry.outTime)}` : '',
                      computeDurationLabel(entry, today, nowTime),
                      entry.reason,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                icon={CheckCircle2}
                onClick={() => handleMarkReturned(entry)}
                disabled={returningId === entry.id}
              >
                {returningId === entry.id ? 'Updating…' : 'Mark returned'}
              </Button>
            </div>
          ))}
        </section>
      )}

      {!isEmployeeRole && (
        <section className={styles.statsRow} aria-label="Movement summary">
          <button
            type="button"
            className={`${styles.statCard} ${scope === 'out' ? styles.statCardActive : ''}`}
            onClick={() => setScope(scope === 'out' ? 'all' : 'out')}
          >
            <span className={`${styles.statDot} ${styles.dotWarning}`} aria-hidden="true" />
            <p className={styles.statValue}>{stats.outNow}</p>
            <p className={styles.statLabel}>Currently out</p>
          </button>
          <article className={styles.statCardStatic}>
            <span className={`${styles.statDot} ${styles.dotSuccess}`} aria-hidden="true" />
            <p className={styles.statValue}>{stats.returnedCount}</p>
            <p className={styles.statLabel}>Returned</p>
          </article>
          <article className={styles.statCardStatic}>
            <span className={`${styles.statDot} ${styles.dotInfo}`} aria-hidden="true" />
            <p className={styles.statValue}>{stats.workCount}</p>
            <p className={styles.statLabel}>Work / Official</p>
          </article>
          <article className={styles.statCardStatic}>
            <span className={`${styles.statDot} ${styles.dotNeutral}`} aria-hidden="true" />
            <p className={styles.statValue}>{stats.totalDuration}</p>
            <p className={styles.statLabel}>Total time out</p>
          </article>
        </section>
      )}

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.scopeTabs} role="tablist" aria-label="Movement view">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              className={`${styles.scopeTab} ${scope === 'all' ? styles.scopeTabActive : ''}`}
              onClick={() => setScope('all')}
            >
              All history
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'today'}
              className={`${styles.scopeTab} ${scope === 'today' ? styles.scopeTabActive : ''}`}
              onClick={() => setScope('today')}
            >
              Today
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'out'}
              className={`${styles.scopeTab} ${scope === 'out' ? styles.scopeTabActive : ''}`}
              onClick={() => setScope('out')}
            >
              Currently out
              {stats.outNow > 0 && <span className={styles.tabBadge}>{stats.outNow}</span>}
            </button>
          </div>

          <div className={styles.filters}>
            {scope === 'all' && (
              <TextInput
                aria-label="Filter by date"
                type="date"
                placeholder="All dates"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className={styles.filterSelect}
              />
            )}
            {!isEmployeeRole && organizations.length > 1 && (
              <SelectInput
                aria-label="Filter by organization"
                value={orgFilter}
                onChange={(e) => {
                  setOrgFilter(e.target.value)
                  setEmployeeFilter('all')
                }}
                options={organizationFilterOptions}
                className={styles.filterSelect}
              />
            )}
            {hasExtraFilters && (
              <button type="button" className={styles.clearBtn} onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={5} label="Loading movement register" />
        ) : enriched.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={ArrowLeftRight}
              title="No movement entries yet"
              description={
                isEmployeeRole
                  ? 'Going out for work, client visit, or a break? Log your movement so your team knows.'
                  : 'Employee movement logs (work visits, errands, and breaks) will appear here in real time.'
              }
              action={
                <Button icon={Plus} onClick={openCreate}>
                  {isEmployeeRole ? 'Log movement' : 'Log entry'}
                </Button>
              }
            />
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {!isEmployeeRole && (
                    <th className={styles.filterTh}>
                      <SelectInput
                        aria-label="Filter by employee"
                        value={employeeFilter}
                        onChange={(e) => setEmployeeFilter(e.target.value)}
                        options={employeeFilterOptions}
                        triggerLabel={employeeFilter === 'all' ? 'Employee' : undefined}
                        hideTriggerAvatar
                        searchable
                        searchPlaceholder="Search employee…"
                        className={`${heading.filter} ${employeeFilter !== 'all' ? heading.neutral : ''}`}
                      />
                    </th>
                  )}
                  <th>Date</th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by purpose"
                      value={purposeFilter}
                      onChange={(e) => setPurposeFilter(e.target.value)}
                      options={PURPOSE_FILTER_OPTIONS}
                      triggerLabel={purposeFilter === 'all' ? 'Purpose' : undefined}
                      className={`${heading.filter} ${purposeFilter !== 'all' ? heading[purposeTone(purposeFilter)] : ''}`}
                    />
                  </th>
                  <th>Destination &amp; Reason</th>
                  <th>Out</th>
                  <th>Return</th>
                  <th>Duration</th>
                  {scope === 'out' ? (
                    <th>Status</th>
                  ) : (
                    <th className={`${styles.filterTh} ${styles.statusTh}`}>
                      <SelectInput
                        aria-label="Filter by status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        options={STATUS_FILTER_OPTIONS}
                        triggerLabel={statusFilter === 'all' ? 'Status' : undefined}
                        className={`${heading.filter} ${
                          statusFilter === 'out'
                            ? heading.warning
                            : statusFilter === 'returned'
                              ? heading.success
                              : ''
                        }`}
                      />
                    </th>
                  )}
                  <th className={styles.actionsCol} />
                </tr>
              </thead>
              <tbody className={styles.tableRows}>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={isEmployeeRole ? 8 : 9} className={styles.emptyCell}>
                      <EmptyState
                        icon={ArrowLeftRight}
                        title={emptyTitle}
                        description="Try switching tabs or clearing your filters."
                      />
                    </td>
                  </tr>
                ) : (
                  filtered.map((m) => (
                  <tr
                    key={m.id}
                    className={`${styles.rowClickable} ${m.status === 'out' ? styles.rowOut : ''}`}
                    onClick={() => openEntry(m.id)}
                  >
                    {!isEmployeeRole && (
                      <td>
                        <div className={styles.empCell}>
                          <Avatar name={m.employeeName} src={m.photoURL} size="sm" viewable={false} />
                          <div className={styles.empInfo}>
                            <span className={styles.empName}>{m.employeeName}</span>
                            {m.department && <span className={styles.empDept}>{m.department}</span>}
                          </div>
                        </div>
                      </td>
                    )}
                    <td>
                      <span className={styles.dateCell}>
                        <CalendarDays size={12} />
                        {m.date ? formatDate(m.date) : '—'}
                      </span>
                    </td>
                    <td>
                      <Badge tone={purposeTone(m.purpose)}>{m.purpose}</Badge>
                    </td>
                    <td>
                      <div className={styles.reasonCell}>
                        {m.destination && (
                          <span className={styles.destLine}>
                            <MapPin size={12} />
                            <span>{m.destination}</span>
                          </span>
                        )}
                        {m.reason && <span className={styles.reasonLine}>{m.reason}</span>}
                        {!m.destination && !m.reason && <span className={styles.muted}>—</span>}
                      </div>
                    </td>
                    <td>
                      <span className={styles.timeCell}>
                        <Clock size={12} />
                        {m.outTime ? formatTime12h(m.outTime) : '—'}
                      </span>
                    </td>
                    <td>
                      {m.returnTime ? (
                        <span className={styles.timeCell}>
                          <Clock size={12} />
                          {formatTime12h(m.returnTime)}
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td>
                      <span className={m.status === 'out' ? styles.durationLive : styles.durationCell}>
                        {computeDurationLabel(m, today, nowTime)}
                      </span>
                    </td>
                    <td>
                      {m.status === 'out' ? (
                        <span className={styles.statusOut}>
                          <span className={styles.statusDotOut} aria-hidden="true" />
                          Out
                        </span>
                      ) : (
                        <Badge tone="success">Returned</Badge>
                      )}
                    </td>
                    <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
                      <div className={styles.rowActions}>
                        {m.status === 'out' && (
                          <button
                            type="button"
                            className={styles.returnBtn}
                            onClick={() => handleMarkReturned(m)}
                            disabled={returningId === m.id}
                          >
                            {returningId === m.id ? 'Saving…' : 'Mark returned'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => openEdit(m)}
                          aria-label="Edit movement"
                          title="Edit"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                          onClick={() => setConfirmDelete(m)}
                          aria-label="Delete movement"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
                )}
              </tbody>
            </table>

            {/* Phones: a simple list; tapping an entry opens its details. */}
            <div className={styles.mobileList}>
              {filtered.length === 0 ? (
                <EmptyState
                  icon={ArrowLeftRight}
                  title={emptyTitle}
                  description="Try switching tabs or clearing your filters."
                />
              ) : (
                filtered.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={styles.mobileRow}
                    onClick={() => openEntry(m.id)}
                  >
                    {!isEmployeeRole && (
                      <Avatar name={m.employeeName} src={m.photoURL} viewable={false} />
                    )}
                    <span className={styles.mobileMain}>
                      <span className={styles.mobileName}>
                        {isEmployeeRole ? m.purpose : m.employeeName}
                      </span>
                      <span className={styles.mobileSub}>
                        {[isEmployeeRole ? m.destination : m.purpose, m.date && formatDate(m.date)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className={styles.mobileSide}>
                      <span className={styles.mobileTime}>
                        {m.outTime ? formatTime12h(m.outTime) : '—'}
                      </span>
                      <span className={m.status === 'out' ? styles.mobileOut : styles.mobileSub}>
                        {m.status === 'out' ? 'Out' : computeDurationLabel(m, today, nowTime)}
                      </span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className={styles.mobileChevron} />
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingId ? 'Edit movement' : 'Log movement'}
        subtitle={
          isEmployeeRole
            ? 'Leave return time empty if you are heading out now.'
            : 'Record when an employee steps out for work or a break.'
        }
        width={480}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="movement-form" disabled={saving}>
              {saving
                ? 'Saving…'
                : editingId
                  ? 'Save changes'
                  : form.returnTime
                    ? 'Save movement'
                    : 'Log going out'}
            </Button>
          </>
        }
      >
        <form id="movement-form" onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          {!isEmployeeRole && (
            <FormField label="Employee" htmlFor="mov-employee" required>
              <SelectInput
                id="mov-employee"
                name="employeeId"
                value={form.employeeId}
                onChange={handleField}
                options={employeeSelectOptions}
                placeholder="Select employee"
                searchable
                searchPlaceholder="Search employee…"
                disabled={saving}
              />
            </FormField>
          )}

          <FormField label="Purpose" htmlFor="mov-purpose">
            <div className={styles.purposePills} role="radiogroup" aria-label="Movement purpose">
              {PURPOSE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={form.purpose === opt.value}
                  className={`${styles.purposePill} ${
                    form.purpose === opt.value ? styles.purposePillActive : ''
                  }`}
                  onClick={() => setForm((prev) => ({ ...prev, purpose: opt.value }))}
                  disabled={saving}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </FormField>

          <FormField label="Destination / Location" htmlFor="mov-dest">
            <TextInput
              id="mov-dest"
              name="destination"
              placeholder="e.g. Client office, Bank, Cafeteria"
              value={form.destination}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <FormField label="Reason / Note" htmlFor="mov-reason" required>
            <TextareaInput
              id="mov-reason"
              name="reason"
              rows={2}
              placeholder="Briefly describe the purpose of stepping out…"
              value={form.reason}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRowThree}>
            <FormField label="Date" htmlFor="mov-date" required>
              <TextInput
                id="mov-date"
                name="date"
                type="date"
                value={form.date}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Out time" htmlFor="mov-out" required>
              <TextInput
                id="mov-out"
                name="outTime"
                type="time"
                value={form.outTime}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Return time" htmlFor="mov-return">
              <TextInput
                id="mov-return"
                name="returnTime"
                type="time"
                placeholder="Still out"
                value={form.returnTime}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          </div>

          {formError && <p className={styles.formError}>{formError}</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedEntry)}
        onClose={() => closeEntry()}
        title="Movement details"
        width={420}
        mobilePage
        footer={
          selectedEntry ? (
            <div className={styles.detailFooter}>
              <div className={styles.detailFooterLeft}>
                <button
                  type="button"
                  className={styles.detailTextBtn}
                  onClick={() => {
                    const entry = selectedEntry
                    closeEntry()
                    openEdit(entry)
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={`${styles.detailTextBtn} ${styles.detailTextDanger}`}
                  onClick={() => {
                    const entry = selectedEntry
                    closeEntry()
                    setConfirmDelete(entry)
                  }}
                >
                  Delete
                </button>
              </div>
              <div className={styles.detailFooterRight}>
                {selectedEntry.status === 'out' ? (
                  <Button
                    size="sm"
                    icon={CheckCircle2}
                    onClick={() => handleMarkReturned(selectedEntry)}
                    disabled={returningId === selectedEntry.id}
                  >
                    {returningId === selectedEntry.id ? 'Updating…' : 'Mark returned'}
                  </Button>
                ) : (
                  <Button
                    variant="soft"
                    size="sm"
                    className={styles.detailClose}
                    onClick={() => closeEntry()}
                  >
                    Close
                  </Button>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {selectedEntry && (
          <div className={styles.detailBody}>
            <div className={styles.detailTop}>
              {!isEmployeeRole ? (
                <div className={styles.empCell}>
                  <Avatar
                    name={selectedEntry.employeeName}
                    src={selectedEntry.photoURL}
                    size="sm"
                    viewable={false}
                  />
                  <div className={styles.empInfo}>
                    <span className={styles.empName}>{selectedEntry.employeeName}</span>
                    {(selectedEntry.employeeCode || selectedEntry.department) && (
                      <span className={styles.empDept}>
                        {[selectedEntry.employeeCode, selectedEntry.department]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <Badge tone={purposeTone(selectedEntry.purpose)}>{selectedEntry.purpose}</Badge>
              )}

              {selectedEntry.status === 'out' ? (
                <span className={styles.statusOut}>
                  <span className={styles.statusDotOut} aria-hidden="true" />
                  Out
                </span>
              ) : (
                <Badge tone="success">Returned</Badge>
              )}
            </div>

            <div className={styles.detailGrid}>
              <div className={styles.detailTimes}>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Out time</span>
                  <span className={styles.detailVal}>
                    {selectedEntry.outTime ? formatTime12h(selectedEntry.outTime) : '—'}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Return time</span>
                  <span className={styles.detailVal}>
                    {selectedEntry.returnTime ? formatTime12h(selectedEntry.returnTime) : 'Still out'}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Duration</span>
                  <span
                    className={
                      selectedEntry.status === 'out' ? styles.detailValLive : styles.detailVal
                    }
                  >
                    {computeDurationLabel(selectedEntry, today, nowTime)}
                  </span>
                </div>
              </div>
              <div className={styles.detailFacts}>
                <div className={`${styles.detailItem} ${styles.detailFirst}`}>
                  <span className={styles.detailLabel}>Purpose</span>
                  <span className={styles.detailVal}>{selectedEntry.purpose}</span>
                </div>
                <div className={`${styles.detailItem} ${styles.detailFirst}`}>
                  <span className={styles.detailLabel}>Date</span>
                  <span className={styles.detailVal}>
                    {selectedEntry.date ? formatDate(selectedEntry.date) : '—'}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Destination</span>
                  <span className={styles.detailVal}>{selectedEntry.destination || '—'}</span>
                </div>
              </div>
            </div>

            {selectedEntry.reason && (
              <div className={styles.detailNoteBlock}>
                <span className={styles.detailLabel}>Reason / Note</span>
                <p className={styles.detailNoteText}>{selectedEntry.reason}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete movement entry"
        message={`Remove this ${confirmDelete?.purpose || 'movement'} entry?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default MovementRegisterPage
