import { useState } from 'react'
import { Paperclip, Plus, X } from 'lucide-react'
import Button from '../../components/common/Button/Button.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import { finance } from '../../services/finance.js'
import { toISODate, addDays } from '../../utils/date.js'
import { EXPENSE_CATEGORIES } from '../Reimbursements/reimbursementConstants.js'
import { currencies, decimal, minor, modules, money, states, sum } from './model.js'
import styles from './Finance.module.css'

function readFile(file) {
  if (!file) return null
  if (file.size > 3145728) throw new Error('Choose a document up to 3 MB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, dataUrl: reader.result })
    reader.onerror = () => reject(new Error('Could not open this file.'))
    reader.readAsDataURL(file)
  })
}

function Field({ title, options, children, wide, required, ...props }) {
  return (
    <label className={wide ? styles.wide : undefined}>
      <span>
        {title}
        {required && ' *'}
      </span>
      {options ? (
        <select {...props} required={required}>
          {options.map((o) =>
            typeof o === 'string' ? (
              <option key={o} value={o}>
                {o.charAt(0).toUpperCase() + o.slice(1)}
              </option>
            ) : (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ),
          )}
        </select>
      ) : (
        children || <input {...props} required={required} />
      )}
    </label>
  )
}

const price = { type: 'number', step: '0.01', min: '0', placeholder: '0.00' }
function Allocations({ values, invoices, change, original }) {
  const items = values.allocations
  const available = invoices.filter(
    (i) => i.clientId === values.clientId && i.currency === values.currency,
  )
  const credit = minor(values.amount) - sum(items)
  function patch(index, data) {
    change(items.map((a, i) => (i === index ? { ...a, ...data } : a)))
  }
  return (
    <div className={styles.allocations}>
      <div className={styles.line}>
        <strong>Invoice allocations</strong>
        <Button
          size="sm"
          variant="surface"
          icon={Plus}
          disabled={!available.length}
          onClick={() => change([...items, { invoiceId: '', amount: '', tds: '' }])}
        >
          Allocate
        </Button>
      </div>
      {items.map((a, index) => (
        <div className={styles.allocation} key={index}>
          <Field
            title="Invoice · available"
            required
            value={a.invoiceId}
            onChange={(e) => patch(index, { invoiceId: e.target.value })}
            options={[
              { id: '', name: 'Choose invoice' },
              ...available.map((i) => {
                const prev = original?.allocations.find((r) => r.invoiceId === i.id)
                const open = minor(i.balance) + minor(prev?.amount) + minor(prev?.tds)
                return {
                  id: i.id,
                  name: i.number + ' · ' + i.date + ' · ' + money(decimal(open), i.currency),
                }
              }),
            ]}
          />
          <Field
            title="Applied"
            {...price}
            required
            value={a.amount}
            onChange={(e) => patch(index, { amount: e.target.value })}
          />
          <Field
            title="TDS"
            {...price}
            value={a.tds}
            onChange={(e) => patch(index, { tds: e.target.value })}
          />
          <button
            aria-label="Remove allocation"
            type="button"
            onClick={() => change(items.filter((_, i) => i !== index))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <p>
        {available.length ? 'Unallocated credit' : 'No matching invoices. Advance credit'} ·{' '}
        {money(decimal(credit), values.currency)}
      </p>
    </div>
  )
}

function RecordForm({ request, workspace, record, onClose, onSaved }) {
  const { kind, self } = request
  const invoice = kind === 'invoice'
  const payment = kind === 'payment'
  const payroll = kind === 'payroll'
  const claim = kind === 'claim'
  const expense = kind === 'expense'
  const [values, setValues] = useState(
    () =>
      record || {
        id: crypto.randomUUID(),
        version: 0,
        currency: 'INR',
        date: toISODate(),
        dueDate: addDays(toISODate(), 30),
        status: states[kind]?.[0],
        employeeId: self ? workspace.employees[0]?.id : '',
        allocations: [],
        deductions: '0',
      },
  )
  const [file, setFile] = useState(null)
  const [removeFile, setRemoveFile] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = (patch) => setValues((old) => ({ ...old, ...patch }))
  const bind = (key) => ({
    value: values[key] ?? '',
    onChange: (e) => update({ [key]: e.target.value }),
  })
  const choices = (items, key, placeholder) => [
    { id: '', name: placeholder },
    ...items.map((i) => ({ ...i, name: i.code ? i.name + ' · ' + i.code : i.name })),
    ...(record && !items.some((i) => i.id === record[key])
      ? [{ id: record[key], name: record.party }]
      : []),
  ]
  const net = minor(values.earnings) - minor(values.deductions)
  const title = (record ? 'Edit ' : 'Add ') + modules[kind][1]
  async function save(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await finance({
        ...request,
        action: 'save',
        id: values.id,
        version: values.version,
        data: { ...values, receipts: undefined, amount: payroll ? decimal(net) : values.amount },
        file: await readFile(file),
        removeFile,
      })
      onSaved(record ? 'Changes saved.' : 'Record saved.')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title={title}
      subtitle={workspace.organizations.find((o) => o.id === request.org)?.name}
      width={700}
      onClose={busy ? undefined : onClose}
      footer={
        <div className={styles.formFooter}>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <Button variant="soft" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="finance-form" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save record'}
          </Button>
        </div>
      }
    >
      <form id="finance-form" className={styles.form} onSubmit={save}>
        {(invoice || payment) && (
          <Field
            title="Client"
            required
            options={choices(workspace.clients, 'clientId', 'Choose client')}
            value={values.clientId || ''}
            onChange={(e) => {
              const client = workspace.clients.find((c) => c.id === e.target.value)
              update({
                clientId: e.target.value,
                allocations: [],
                currency: currencies.includes(client?.currency) ? client.currency : 'INR',
              })
            }}
          />
        )}
        {invoice && <Field title="Invoice number" required maxLength={80} {...bind('number')} />}
        {(payroll || claim) && (
          <Field
            title="Employee"
            required
            disabled={self || !!record}
            options={choices(workspace.employees, 'employeeId', 'Choose employee')}
            {...bind('employeeId')}
          />
        )}
        {expense && <Field title="Vendor or payee" required {...bind('party')} />}
        {payroll ? (
          <Field
            title="Pay month"
            type="month"
            required
            value={values.date.slice(0, 7)}
            onChange={(e) => update({ date: e.target.value + '-01' })}
          />
        ) : (
          <Field title={claim ? 'Expense date' : 'Date'} type="date" required {...bind('date')} />
        )}
        {invoice && (
          <Field title="Due date" type="date" required min={values.date} {...bind('dueDate')} />
        )}
        {(claim || expense) && (
          <>
            <Field title="Category" required list="categories" {...bind('category')} />
            <datalist id="categories">
              {[...EXPENSE_CATEGORIES, 'Rent', 'Marketing', 'Utilities'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
          </>
        )}
        {invoice && workspace.services.length > 0 && (
          <Field
            title="Use a catalog service"
            wide
            value=""
            options={[
              { id: '', name: 'Optional · fill description and INR price' },
              ...workspace.services,
            ]}
            onChange={(e) => {
              const service = workspace.services.find((s) => s.id === e.target.value)
              if (service)
                update({
                  description: service.name,
                  ...(values.currency === 'INR' && !values.amount ? { amount: service.price } : {}),
                })
            }}
          />
        )}
        {!payroll && (
          <Field
            title={claim ? 'Purpose' : 'Description'}
            required={invoice || claim}
            wide
            maxLength={1000}
            {...bind('description')}
          />
        )}
        <Field
          title="Currency"
          options={currencies}
          value={values.currency}
          onChange={(e) => update({ currency: e.target.value, allocations: [] })}
        />
        {payroll ? (
          <>
            <Field title="Earnings" required {...price} {...bind('earnings')} />
            <Field title="Deductions" {...price} {...bind('deductions')} />
            <Field title="Net pay" readOnly value={money(decimal(net), values.currency)} />
          </>
        ) : (
          <Field
            title={payment ? 'Amount received' : claim ? 'Claimed amount' : 'Total including tax'}
            {...price}
            min="0.01"
            required
            {...bind('amount')}
          />
        )}
        {(invoice || expense) && (
          <>
            <Field title="Tax included" {...price} {...bind('tax')} />
            <Field title="Project" {...bind('project')} />
          </>
        )}
        {payment && (
          <Allocations
            values={values}
            invoices={workspace.invoices}
            original={record}
            change={(allocations) => update({ allocations })}
          />
        )}
        {states[kind] && !self && (
          <Field title="Status" options={states[kind]} {...bind('status')} />
        )}
        {claim && !self && ['approved', 'paid'].includes(values.status) && (
          <Field
            title="Approved amount"
            {...price}
            placeholder={values.amount || 'Full amount'}
            {...bind('approved')}
          />
        )}
        {claim && values.status === 'rejected' && (
          <Field title="Rejection reason" required {...bind('reason')} />
        )}
        {states[kind] && values.status === 'paid' && (
          <Field title="Paid on" type="date" required {...bind('paidDate')} />
        )}
        {(payment || expense) && (
          <Field title="Payment method" placeholder="Cash, UPI, cheque…" {...bind('method')} />
        )}
        {!self && !invoice && <Field title="Reference" {...bind('reference')} />}
        <Field title="Notes" wide>
          <textarea rows={2} maxLength={2000} {...bind('notes')} />
        </Field>
        <div className={styles.wide}>
          {record?.fileName && !removeFile && (
            <div className={styles.line}>
              <span>{record.fileName}</span>
              <Button size="sm" variant="danger" onClick={() => setRemoveFile(true)}>
                Remove
              </Button>
            </div>
          )}
          <label>
            <span>
              <Paperclip size={13} /> {payroll ? 'Payslip' : 'Supporting document'} · PDF, JPG or
              PNG up to 3 MB
            </span>
            <input
              type="file"
              accept=".pdf,.jpeg,.jpg,.png"
              onChange={(e) => setFile(e.target.files[0])}
            />
          </label>
        </div>
      </form>
    </Modal>
  )
}
export default RecordForm
