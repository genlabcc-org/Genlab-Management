import { useEffect, useState, useSyncExternalStore } from 'react'
import { Download, FileText, Paperclip, Plus, RotateCcw, Search } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Button from '../../components/common/Button/Button.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import { useFinance } from '../../context/FinanceContext.jsx'
import { downloadCsv } from '../../utils/csv.js'
import { formatDate, toISODate } from '../../utils/date.js'
import RecordForm from './RecordForm.jsx'
import RecordDetail from './RecordDetail.jsx'
import { decimal, filtered, modules, money, summary } from './model.js'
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
const subtitles = {
  invoice: 'Track issued invoices, due dates and outstanding balances.',
  payment: 'Record incoming payments and apply them to invoices.',
  expense: 'Review company spending and paid employee claims.',
  claim: 'Keep receipts, decisions and payment dates together.',
  payroll: 'Record monthly earnings, deductions and net pay.',
  report: 'Review recorded amounts by organization and currency.',
}
const tiles = {
  invoice: ['Billed', 'Outstanding'],
  payment: ['Received', 'Advances', 'TDS'],
  expense: ['Expenses'],
  claim: ['Pending claims'],
  payroll: ['Net payroll'],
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

function Register({ kind }) {
  const { cache, self, selectOrganization } = useFinance()
  const revision = useSyncExternalStore(cache.subscribe, cache.revision)
  const [org, setOrg] = useState('')
  const [workspace, setWorkspace] = useState(() => cache.peek(kind))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState(initial)
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState('')
  const report = kind === 'report'
  const title = self ? 'My reimbursements' : modules[kind][0]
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
    setDialog(null)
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
  const currencyOptions = [{ value: '', label: 'All currencies' }, ...choiceOptions('currency')]
  const organizationOptions = (workspace?.organizations || []).map((o) => ({
    value: o.id,
    label: o.name,
  }))
  return (
    <div className={styles.page}>
      <PageHeader
        title={title}
        subtitle={subtitles[kind]}
        actions={
          <>
            <Button
              icon={Download}
              variant="surface"
              disabled={!rows.length}
              onClick={() => exportRows(rows, kind)}
            >
              Export CSV
            </Button>
            {!report && (
              <Button icon={Plus} disabled={!workspace} onClick={() => setDialog({ edit: true })}>
                Add {modules[kind][1]}
              </Button>
            )}
          </>
        }
      />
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
          <div className={styles.scope}>
            <SelectInput
              aria-label="Organization"
              name="organization"
              value={workspace.org}
              disabled={refreshing}
              onChange={(e) => switchOrganization(e.target.value)}
              options={organizationOptions}
              placeholder="Select organization"
              className={styles.orgSelect}
            />
            <div className={styles.line}>
              {!report && (
                <button
                  className={styles.toggle}
                  onClick={() => setFilters({ ...initial, archived: !filters.archived })}
                >
                  {filters.archived ? 'Show active' : 'View archive'}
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
          {!filters.archived && <Totals rows={rows} kind={kind} payroll={workspace.payroll} />}
          <section className={styles.panel}>
            <div className={styles.filters}>
              <label className={styles.search}>
                <Search size={16} />
                <input
                  aria-label="Search records"
                  placeholder="Search records…"
                  type="search"
                  {...bind('query')}
                />
              </label>
              <label>
                From
                <input type="date" {...bind('from')} />
              </label>
              <label>
                To
                <input type="date" {...bind('to')} />
              </label>
              <SelectInput
                aria-label="Status"
                name="status"
                options={statusOptions}
                className={styles.filterSelect}
                {...bind('status')}
              />
              {report && (
                <SelectInput
                  aria-label="Record type"
                  name="kind"
                  options={kindOptions}
                  className={styles.filterSelect}
                  {...bind('kind')}
                />
              )}
              {new Set(all.map((r) => r.currency)).size > 1 && (
                <SelectInput
                  aria-label="Currency"
                  name="currency"
                  options={currencyOptions}
                  className={styles.filterSelect}
                  {...bind('currency')}
                />
              )}
              <button
                className={styles.toggle}
                onClick={() => setFilters({ ...initial, archived: filters.archived })}
              >
                Reset
              </button>
            </div>
            {filters.archived && (
              <p className={styles.note}>Archive · excluded from active totals</p>
            )}
            {rows.length ? (
              <div className={styles.scroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>
                        {report ? 'Type / name' : kind === 'invoice' ? 'Invoice / client' : 'Name'}
                      </th>
                      <th>{kind === 'payroll' ? 'Month' : 'Date'}</th>
                      <th>{kind === 'invoice' ? 'Due date' : 'Details'}</th>
                      <th>Status</th>
                      <th className={styles.num}>{kind === 'payroll' ? 'Net pay' : 'Amount'}</th>
                      {['invoice', 'payment'].includes(kind) && (
                        <th className={styles.num}>
                          {kind === 'invoice' ? 'Outstanding' : 'Credit'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const name = r.number || r.party
                      const open = () => setDialog({ record: r })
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
                          <td>{r.kind === 'payroll' ? r.date.slice(0, 7) : formatDate(r.date)}</td>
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
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={FileText}
                title={all.length ? 'No matching records' : 'No records yet'}
                description={
                  all.length
                    ? 'Try a different search or date range.'
                    : report
                      ? 'Saved entries will appear here.'
                      : 'Add a record to get started.'
                }
              />
            )}
          </section>
          {dialog?.edit && (
            <RecordForm
              request={request}
              workspace={workspace}
              record={dialog.record}
              onClose={() => setDialog(null)}
              onSaved={saved}
            />
          )}
          {dialog && !dialog.edit && (
            <RecordDetail
              request={request}
              record={dialog.record}
              onClose={() => setDialog(null)}
              onEdit={() => setDialog({ ...dialog, edit: true })}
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
