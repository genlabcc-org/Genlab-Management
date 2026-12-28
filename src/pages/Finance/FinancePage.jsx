import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Archive, ChevronDown, ChevronRight, Download, FileText, Paperclip, Plus, RotateCcw } from 'lucide-react'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import Button from '../../components/common/Button/Button.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import { useFinance } from '../../context/FinanceContext.jsx'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { downloadCsv } from '../../utils/csv.js'
import { formatDate, toISODate } from '../../utils/date.js'
import RecordForm from './RecordForm.jsx'
import RecordDetail from './RecordDetail.jsx'
import { decimal, filtered, modules, money, summary } from './model.js'
import heading from '../../styles/headingFilter.module.css'
import phone from '../../styles/phoneList.module.css'
import styles from './Finance.module.css'

const initial = { query: '', from: '', to: '', currency: '', status: '', archived: false, kind: '' }
const tones = {
  paid: 'success',
  allocated: 'success',
  approved: 'info',
  rejected: 'danger',
  partial: 'warning',
  pending: 'warning',
  advance: 'purple',
}
const tiles = {
  invoice: ['Billed', 'Outstanding'],
  payment: ['Received', 'Advances', 'TDS'],
  expense: ['Expenses'],
  claim: ['Pending claims'],
  payroll: ['Net payroll'],
}
function DateRangeHeader({ label, from, to, onChange }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const triggerRef = useRef(null)
  const popRef = useRef(null)
  const active = Boolean(from || to)

  useEffect(() => {
    if (!open) return undefined
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = 248
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
      setPos({ top: rect.bottom + 6, left })
    }
    updatePos()
    const onPointerDown = (e) => {
      if (triggerRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', updatePos, true)
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, true)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const display =
    from && to
      ? `${formatDate(from, { day: 'numeric', month: 'short' })} – ${formatDate(to, { day: 'numeric', month: 'short' })}`
      : from
        ? `From ${formatDate(from, { day: 'numeric', month: 'short' })}`
        : to
          ? `Until ${formatDate(to, { day: 'numeric', month: 'short' })}`
          : label

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.thFilterBtn} ${active ? styles.thFilterBtnActive : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Filter by ${label.toLowerCase()}`}
      >
        <span>{display}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className={styles.datePopover}
            style={{ top: pos.top, left: pos.left }}
          >
            <label className={styles.dateField}>
              <span>From</span>
              <input
                type="date"
                value={from}
                onChange={(e) => onChange({ from: e.target.value, to })}
              />
            </label>
            <label className={styles.dateField}>
              <span>To</span>
              <input
                type="date"
                value={to}
                onChange={(e) => onChange({ from, to: e.target.value })}
              />
            </label>
            {active && (
              <button
                type="button"
                className={styles.dateClearBtn}
                onClick={() => {
                  onChange({ from: '', to: '' })
                  setOpen(false)
                }}
              >
                Clear dates
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}

function Totals({ rows, kind, payroll }) {
  const currencies = [...new Set(rows.map((r) => r.currency))]
  return currencies.map((currency) => {
    const group = rows.filter((r) => r.currency === currency)
    const values = summary(group)
    const keys =
      tiles[kind] || Object.keys(values).filter((key) => key !== 'Net payroll' || payroll)
    return (
      <div className={styles.totals} key={currency}>
        <div>
          <span>Records · {currency}</span>
          <strong>{group.length}</strong>
        </div>
        {keys.map((key) => (
          <div key={key}>
            <span>{key}</span>
            <strong>{money(decimal(values[key]), currency)}</strong>
          </div>
        ))}
      </div>
    )
  })
}

function exportRows(rows, kind) {
  const fields = [
    'kind',
    'number',
    'date',
    'party',
    'description',
    'category',
    'source',
    'project',
    'currency',
    'amount',
    'tax',
    'earnings',
    'deductions',
    'approved',
    'status',
    'dueDate',
    'overdue',
    'cash',
    'tds',
    'balance',
    'credit',
    'paidDate',
    'method',
    'reference',
    'reason',
    'notes',
    'fileName',
    'archived',
  ].filter((key) => rows.some((r) => r[key] != null))
  const safe = (value) => {
    if (typeof value !== 'string') return value
    const normalized = value.replace(/\r\n?/g, '\n')
    return /^\s*[=+@-]/.test(normalized) ? "'" + normalized : normalized
  }
  const allocations = kind === 'payment'
  if (allocations) fields.push('allocations')
  downloadCsv(
    kind + '-' + toISODate() + '.csv',
    fields,
    rows.map((r) =>
      fields.map((k) =>
        safe(
          k === 'allocations'
            ? r.allocations.map((a) => a.number + ': ' + a.amount + ' + TDS ' + a.tds).join(' | ')
            : r[k],
        ),
      ),
    ),
  )
}

function PhoneRow({ row, title, detail, onOpen }) {
  const Row = onOpen ? 'button' : 'div'
  return (
    <Row {...(onOpen ? { type: 'button', onClick: onOpen } : {})} className={phone.row}>
      <span className={phone.main}>
        <span className={phone.name}>
          {title} {row.fileName && <Paperclip size={12} />}
        </span>
        <span className={phone.sub}>
          {[...detail, row.kind === 'payroll' ? row.date.slice(0, 7) : formatDate(row.date)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className={styles.phoneAmount}>
        {money(row.amount, row.currency)}
        <Badge tone={row.overdue ? 'danger' : tones[row.status]} className={styles.phoneStatus}>
          {row.overdue ? 'overdue' : row.status}
        </Badge>
      </span>
      {onOpen && <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />}
    </Row>
  )
}

function Register({ kind }) {
  const { cache, self, selectOrganization } = useFinance()
  const revision = useSyncExternalStore(cache.subscribe, cache.revision)
  const [org, setOrg] = useState('')
  const [workspace, setWorkspace] = useState(() => cache.peek(kind))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState(initial)
  const [form, setForm] = useState(null) // { record } while adding or editing
  // The open record is in the address, so the phone's Back button returns to the list.
  const [openedId, setOpenedId] = useOpenedId('record')
  const [toast, setToast] = useState('')
  const report = kind === 'report'
  const request = { kind, self, org: workspace?.org }
  useEffect(() => {
    // A navigation unsubscribes this view without cancelling a request
    // another click or React Strict Mode may already be sharing.
    let active = true
    cache
      .load(kind, org)
      .then((data) => {
        if (!active || !data) return
        setWorkspace(data)
        selectOrganization(data.org)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setWorkspace(null)
        setError(err.message)
      })
      .finally(() => {
        if (active) setRefreshing(false)
      })
    return () => {
      active = false
    }
  }, [kind, cache, org, revision, selectOrganization])

  // Employees have no Refresh button: their claims reload when they come back to the app. Not while
  // a form is open, since choosing a file also leaves and returns to the page.
  const formOpen = Boolean(form)
  const loadedOrg = workspace?.org
  useEffect(() => {
    if (!self || formOpen || !loadedOrg) return undefined
    const reload = () => {
      if (document.visibilityState === 'visible') cache.invalidate(loadedOrg)
    }
    window.addEventListener('focus', reload)
    document.addEventListener('visibilitychange', reload)
    return () => {
      window.removeEventListener('focus', reload)
      document.removeEventListener('visibilitychange', reload)
    }
  }, [self, formOpen, loadedOrg, cache])

  function refresh() {
    setError('')
    setRefreshing(true)
    if (workspace) setOrg(workspace.org)
    cache.invalidate(workspace?.org || org)
  }
  function switchOrganization(nextOrg) {
    setFilters(initial)
    setWorkspace(cache.peek(kind, nextOrg))
    setError('')
    setOrg(nextOrg)
  }
  function saved(message) {
    setForm(null)
    setOpenedId('')
    setToast(message)
    setFilters(initial)
    setWorkspace(null)
    setOrg(request.org)
    cache.invalidate(request.org)
  }
  function bind(key) {
    return {
      value: filters[key],
      onChange: (e) => setFilters({ ...filters, [key]: e.target.value }),
    }
  }
  const all = workspace?.rows || []
  const rows = filtered(all, filters)
  const opened = openedId && !report ? all.find((r) => r.id === openedId) || null : null
  const choiceOptions = (key) =>
    [...new Set(all.map((r) => r[key]).filter(Boolean))]
      .sort()
      .map((value) => ({ value, label: value }))
  const statusOptions = [
    { value: '', label: 'All statuses' },
    ...choiceOptions('status'),
    ...(all.some((r) => r.overdue) ? [{ value: 'overdue', label: 'Overdue' }] : []),
  ]
  const kindOptions = [{ value: '', label: 'All types' }, ...choiceOptions('kind')]
  const hasMultiCurrency = new Set(all.map((r) => r.currency)).size > 1
  const currencyOptions = [{ value: '', label: 'All currencies' }, ...choiceOptions('currency')]
  const hasFilters = Boolean(
    filters.query.trim() ||
      filters.from ||
      filters.to ||
      filters.status ||
      filters.kind ||
      filters.currency,
  )
  const archiveLabel = filters.archived ? 'Show active' : 'View archive'
  const toggleArchive = () => setFilters({ ...initial, archived: !filters.archived })
  const colSpan = ['invoice', 'payment'].includes(kind) ? 6 : 5

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={filters.query}
          onChange={(query) => setFilters((prev) => ({ ...prev, query }))}
          placeholder="Search records…"
          label="Search records"
          width={240}
        />
      </TopbarActions>

      <TopbarActions slot="actions">
        {!self && (
          <Button
            size="sm"
            icon={Download}
            variant="soft"
            disabled={!rows.length}
            onClick={() => exportRows(rows, kind)}
            className={styles.barBtn}
          >
            Export CSV
          </Button>
        )}
        {!report && (
          <Button
            size="sm"
            icon={Plus}
            disabled={!workspace}
            onClick={() => setForm({})}
            aria-label={`Add ${modules[kind][1]}`}
            data-mobile-icon=""
          >
            <span>Add {modules[kind][1]}</span>
          </Button>
        )}
        {!self && (
          <OverflowMenu
            items={[
              {
                label: 'Export CSV',
                icon: Download,
                onClick: () => exportRows(rows, kind),
                disabled: !rows.length,
              },
              ...(report
                ? []
                : [{ label: archiveLabel, icon: Archive, onClick: toggleArchive, disabled: !workspace }]),
              {
                label: refreshing ? 'Refreshing…' : 'Refresh',
                icon: RotateCcw,
                onClick: refresh,
                disabled: refreshing,
              },
            ]}
          />
        )}
      </TopbarActions>
      {error && (
        <div role="alert" className={styles.error}>
          {error}{' '}
          <Button size="sm" onClick={() => refresh()}>
            Retry
          </Button>
        </div>
      )}
      {!workspace && !error && <DataStatus loading label="Loading finance records" />}
      {workspace && (
        <>
          {!self && (
            <div className={styles.scope}>
              <div className={styles.orgTabs} role="tablist" aria-label="Organization">
                {(workspace.organizations || []).map((o) => {
                  const active = workspace.org === o.id
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      disabled={refreshing}
                      onClick={() => !active && switchOrganization(o.id)}
                      className={`${styles.orgTab} ${active ? styles.orgTabActive : ''}`}
                    >
                      {o.name}
                    </button>
                  )
                })}
              </div>
              <div className={`${styles.line} ${styles.scopeActions}`}>
                {!report && (
                  <button
                    className={styles.toggle}
                    onClick={toggleArchive}
                  >
                    {archiveLabel}
                  </button>
                )}
                <Button
                  variant="surface"
                  size="sm"
                  icon={RotateCcw}
                  onClick={refresh}
                  disabled={refreshing}
                >
                  {refreshing ? 'Refreshing…' : 'Refresh'}
                </Button>
              </div>
            </div>
          )}
          {!filters.archived && <Totals rows={rows} kind={kind} payroll={workspace.payroll} />}
          <section className={styles.panel}>
            {(filters.archived || hasFilters) && (
              <div className={styles.panelBar}>
                {filters.archived ? (
                  <p className={styles.note}>Archive · excluded from active totals</p>
                ) : (
                  <span />
                )}
                {hasFilters && (
                  <button
                    type="button"
                    className={styles.clearFiltersBtn}
                    onClick={() => setFilters({ ...initial, archived: filters.archived })}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
            {all.length ? (
              <div className={styles.scroll}>
                <table className={`${styles.table} ${phone.headOnly}`}>
                  <thead>
                    <tr>
                      <th className={report ? styles.filterTh : undefined}>
                        {report ? (
                          <SelectInput
                            aria-label="Record type"
                            name="kind"
                            options={kindOptions}
                            triggerLabel={filters.kind === '' ? 'Type / name' : undefined}
                            className={`${heading.filter} ${styles.headSelect} ${filters.kind ? heading.neutral : ''}`}
                            {...bind('kind')}
                          />
                        ) : kind === 'invoice' ? (
                          'Invoice / client'
                        ) : (
                          'Name'
                        )}
                      </th>
                      <th className={styles.filterTh}>
                        <DateRangeHeader
                          label={kind === 'payroll' ? 'Month' : 'Date'}
                          from={filters.from}
                          to={filters.to}
                          onChange={({ from, to }) =>
                            setFilters((prev) => ({ ...prev, from, to }))
                          }
                        />
                      </th>
                      <th>{kind === 'invoice' ? 'Due date' : 'Details'}</th>
                      <th className={styles.filterTh}>
                        <SelectInput
                          aria-label="Status"
                          name="status"
                          options={statusOptions}
                          triggerLabel={filters.status === '' ? 'Status' : undefined}
                          className={`${heading.filter} ${styles.headSelect} ${filters.status ? heading[tones[filters.status]] || heading.neutral : ''}`}
                          {...bind('status')}
                        />
                      </th>
                      <th
                        className={`${styles.num} ${hasMultiCurrency ? styles.filterThNum : ''}`}
                      >
                        {hasMultiCurrency ? (
                          <SelectInput
                            aria-label="Currency"
                            name="currency"
                            options={currencyOptions}
                            triggerLabel={
                              filters.currency === ''
                                ? kind === 'payroll'
                                  ? 'Net pay'
                                  : 'Amount'
                                : undefined
                            }
                            className={`${heading.filter} ${styles.headSelect} ${filters.currency ? heading.neutral : ''}`}
                            {...bind('currency')}
                          />
                        ) : kind === 'payroll' ? (
                          'Net pay'
                        ) : (
                          'Amount'
                        )}
                      </th>
                      {['invoice', 'payment'].includes(kind) && (
                        <th className={styles.num}>
                          {kind === 'invoice' ? 'Outstanding' : 'Credit'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length ? (
                      rows.map((r) => {
                        const name = r.number || r.party
                        const open = () => setOpenedId(r.id)
                        return (
                          <tr
                            key={r.kind + r.id}
                            onClick={report ? undefined : open}
                            className={report ? undefined : styles.clickable}
                          >
                            <td>
                              {report ? (
                                <>
                                  <strong>{modules[r.kind][0]}</strong>
                                  <small>
                                    {r.party} {r.number}
                                  </small>
                                </>
                              ) : (
                                <>
                                  <button
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      open()
                                    }}
                                  >
                                    {name} {r.fileName && <Paperclip size={12} />}
                                  </button>
                                  <small>{r.number ? r.party : r.source || r.reference}</small>
                                </>
                              )}
                            </td>
                            <td>
                              {r.kind === 'payroll' ? r.date.slice(0, 7) : formatDate(r.date)}
                            </td>
                            <td>
                              {kind === 'invoice'
                                ? formatDate(r.dueDate)
                                : r.category ||
                                  r.project ||
                                  r.description ||
                                  r.method ||
                                  r.reference ||
                                  (r.paidDate && 'Paid ' + formatDate(r.paidDate)) ||
                                  '—'}
                            </td>
                            <td>
                              <Badge tone={tones[r.status]}>{r.status}</Badge>{' '}
                              {r.overdue && <Badge tone="danger">overdue</Badge>}
                            </td>
                            <td className={styles.num}>{money(r.amount, r.currency)}</td>
                            {['invoice', 'payment'].includes(kind) && (
                              <td className={styles.num}>
                                {money(r.balance ?? r.credit, r.currency)}
                              </td>
                            )}
                          </tr>
                        )
                      })
                    ) : (
                      <tr>
                        <td colSpan={colSpan} className={styles.emptyCell}>
                          <EmptyState
                            icon={FileText}
                            title="No matching records"
                            description="Try clearing your search or column filters."
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* Phones: a simple list; tapping a record opens its details. */}
                <div className={phone.list}>
                  {rows.length === 0 && (
                    <EmptyState
                      icon={FileText}
                      title="No matching records"
                      description="Try clearing your search or the filters."
                    />
                  )}
                  {rows.map((r) => (
                    <PhoneRow
                      key={r.kind + r.id}
                      row={r}
                      // Employees only see their own claims, so the claim is more useful than the name.
                      title={self ? r.description || r.category || r.party : r.number || r.party}
                      detail={
                        report
                          ? [modules[r.kind][0], r.number && r.party]
                          : [self ? r.category : r.number ? r.party : r.category || r.source]
                      }
                      onOpen={report ? undefined : () => setOpenedId(r.id)}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={FileText}
                title="No records yet"
                description={
                  report ? 'Saved entries will appear here.' : 'Add a record to get started.'
                }
              />
            )}
          </section>
          {form && (
            <RecordForm
              request={request}
              workspace={workspace}
              record={form.record}
              onClose={() => setForm(null)}
              onSaved={saved}
            />
          )}
          {opened && !form && (
            <RecordDetail
              request={request}
              record={opened}
              onClose={() => setOpenedId('')}
              onEdit={() => {
                setForm({ record: opened })
                setOpenedId('')
              }}
              onSaved={saved}
            />
          )}
        </>
      )}
      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}

export default function FinancePage({ kind }) {
  const { scope } = useFinance()
  return <Register key={scope + kind} kind={kind} />
}
