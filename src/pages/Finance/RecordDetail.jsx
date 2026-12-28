import { useState } from 'react'
import { Archive, Download, History, Pencil } from 'lucide-react'
import Button from '../../components/common/Button/Button.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import { finance } from '../../services/finance.js'
import { formatDate } from '../../utils/date.js'
import { modules, money } from './model.js'
import styles from './Finance.module.css'

const labels = {
  party: 'Name',
  date: 'Date',
  number: 'Invoice',
  description: 'Description',
  category: 'Category',
  source: 'Source',
  project: 'Project',
  amount: 'Amount',
  currency: 'Currency',
  tax: 'Tax included',
  dueDate: 'Due date',
  cash: 'Received',
  balance: 'Outstanding',
  credit: 'Unallocated',
  tds: 'TDS',
  approved: 'Approved amount',
  earnings: 'Earnings',
  deductions: 'Deductions',
  method: 'Method',
  reference: 'Reference',
  status: 'Status',
  paidDate: 'Paid on',
  reason: 'Rejection reason',
  notes: 'Notes',
  fileName: 'Document',
}
const dateFields = ['date', 'dueDate', 'paidDate']

function Facts({ row }) {
  const currencyFields = [
    'amount',
    'tax',
    'cash',
    'balance',
    'tds',
    'credit',
    'approved',
    'earnings',
    'deductions',
  ]
  return (
    <dl className={styles.facts}>
      {Object.entries(labels)
        .filter(([key]) => row[key] != null && row[key] !== '')
        .map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {currencyFields.includes(key)
                ? money(row[key], row.currency)
                : dateFields.includes(key)
                  ? formatDate(row[key])
                  : row[key]}
            </dd>
          </div>
        ))}
      {row.allocations?.map((a) => (
        <div key={a.invoiceId}>
          <dt>Invoice {a.number || a.invoiceId}</dt>
          <dd>
            {money(a.amount, row.currency)} + {money(a.tds, row.currency)} TDS
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default function RecordDetail({ request, record, onClose, onEdit, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState(null)
  const linked = record.source === 'Reimbursement'
  const editable = !linked && !record.archived && (!request.self || record.status === 'pending')
  async function run(action) {
    setBusy(true)
    setError('')
    try {
      const result = await finance({ ...request, action, id: record.id, version: record.version })
      if (action === 'history') setHistory(result)
      if (action === 'archive') onSaved('Record archived.')
      if (action === 'file') {
        const link = document.createElement('a')
        link.href = result.dataUrl
        link.download = result.name
        link.click()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      mobilePage
      title={record.number || record.party}
      subtitle={record.archived ? 'Archived' : modules[record.kind][0]}
      onClose={busy ? undefined : onClose}
      footer={
        confirm ? (
          <>
            <Button variant="soft" disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => run('archive')}>
              Confirm archive
            </Button>
          </>
        ) : (
          <>
            {editable && (
              <Button
                variant="danger"
                icon={Archive}
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                Archive
              </Button>
            )}
            <Button variant="soft" onClick={onClose} className={styles.closeBtn}>
              Close
            </Button>
            {editable && (
              <Button icon={Pencil} disabled={busy} onClick={onEdit}>
                Edit
              </Button>
            )}
          </>
        )
      }
    >
      {confirm ? (
        <p>Archive this entry and exclude it from all active totals? Its history will be kept.</p>
      ) : (
        <div className={styles.detail}>
          <Facts row={record} />
          {record.receipts?.length > 0 && (
            <section>
              <strong>Payment history</strong>
              {record.receipts.map((r, i) => (
                <div key={i} className={styles.line}>
                  <span>
                    {formatDate(r.date)} {r.reference}
                  </span>
                  <b>
                    {money(r.amount, record.currency)} + {money(r.tds, record.currency)} TDS
                  </b>
                </div>
              ))}
            </section>
          )}
          {linked && (
            <p>This expense comes from a paid claim. Make corrections in Reimbursements.</p>
          )}
          {record.fileName && (
            <Button icon={Download} variant="soft" disabled={busy} onClick={() => run('file')}>
              Download document
            </Button>
          )}
          {!history && !linked && (
            <Button variant="soft" icon={History} disabled={busy} onClick={() => run('history')}>
              Change history
            </Button>
          )}
          {history?.map((h) => (
            <details key={h.version}>
              <summary>
                {h.action} · {h.actor} · {new Date(h.changed_at).toLocaleString('en-IN')}
              </summary>
              <Facts row={h.snapshot} />
            </details>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </Modal>
  )
}
