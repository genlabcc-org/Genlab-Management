import { currencies, minor, modules, states, sum } from '../src/pages/Finance/model.js'

export class FinanceError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(condition, message, status) {
  if (!condition) throw new FinanceError(message, status)
}

export function allowed(access, kind, self) {
  if (self) return kind === 'claim' && !!access.employee_id
  return Object.hasOwn(modules, kind) && access.permissions.includes(modules[kind][2])
}

const validDate = (v) =>
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v
function amount(value, optional = false) {
  check(value == null || ['number', 'string'].includes(typeof value), 'Invalid amount.')
  const n = minor(value)
  check(
    Number.isSafeInteger(n) && n >= (optional ? 0 : 1),
    'Check amounts. Use up to 11 digits and two decimal places.',
  )
  return String(value || '0')
}

export function validateFile(file) {
  if (!file) return null
  const { name, dataUrl } = file
  check(
    typeof name === 'string' && name.length > 0 && name.length <= 200 && !/[\p{Cc}/\\]/u.test(name),
    'Choose a document with a valid filename.',
  )
  check(typeof dataUrl === 'string' && dataUrl.length <= 4194400, 'Maximum document size is 3 MB.')
  const [header, data] = dataUrl.split(',', 2)
  const signature = {
    'data:application/pdf;base64': 'JVBERi0',
    'data:image/png;base64': 'iVBORw0KGgo',
    'data:image/jpeg;base64': '/9j/',
  }[header]
  check(
    typeof signature === 'string' &&
      data?.startsWith(signature) &&
      /^[A-Za-z0-9+/]+=*$/.test(data) &&
      Buffer.byteLength(data, 'base64') <= 3145728,
    'Upload a PDF, JPG or PNG up to 3 MB.',
  )
  return { name, dataUrl: header + ',' + data }
}

export function cleanRecord(kind, input, previous, masters, selfId) {
  const text = (field, required = false, limit = 200) => {
    check(typeof (input[field] ?? '') === 'string', 'Invalid field.')
    const value = String(input[field] ?? '').trim()
    check((!required || value) && value.length <= limit, 'Check the ' + field + ' field.')
    return value
  }
  const d = { date: text('date'), currency: text('currency'), notes: text('notes', false, 2000) }
  check(validDate(d.date) && currencies.includes(d.currency), 'Check date and currency.')
  if (kind === 'payroll') check(input.amount != null && input.amount !== '', 'Net pay is required.')
  d.amount = amount(input.amount, kind === 'payroll')
  const employee = ['payroll', 'claim'].includes(kind)
  if (employee || kind !== 'expense') {
    const key = employee ? 'employeeId' : 'clientId'
    d[key] = selfId || text(key, true)
    if (employee && previous)
      check(d[key] === previous.employeeId, 'Archive and re-enter to change the employee.')
    const match = (employee ? masters.employees : masters.clients).find((m) => m.id === d[key])
    check(match || previous?.[key] === d[key], 'Choose a person or client in this organization.')
    d.party = previous?.[key] === d[key] ? previous.party : match.name
  } else d.party = text('party', true)
  if (kind !== 'payroll')
    d.description = text('description', ['invoice', 'claim'].includes(kind), 1000)
  if (['expense', 'claim'].includes(kind)) d.category = text('category', true)
  if (kind === 'invoice' || kind === 'expense') {
    d.tax = amount(input.tax, true)
    check(minor(d.tax) <= minor(d.amount), 'Included tax cannot exceed the total.')
    d.project = text('project')
  }
  if (kind === 'invoice') {
    d.number = text('number', true, 80)
    d.dueDate = text('dueDate')
    check(
      validDate(d.dueDate) && d.dueDate >= d.date,
      'Due date must be on or after the invoice date.',
    )
  }
  if (kind === 'payment') {
    check(
      Array.isArray(input.allocations) && input.allocations.length <= 200,
      'Check invoice allocations.',
    )
    d.allocations = input.allocations.map((a) => ({
      invoiceId: String(a.invoiceId),
      amount: amount(a.amount, true),
      tds: amount(a.tds, true),
    }))
    check(
      new Set(d.allocations.map((a) => a.invoiceId)).size === d.allocations.length,
      'Select each invoice only once.',
    )
    check(sum(d.allocations) <= minor(d.amount), 'Cash allocations exceed the payment.')
  }
  if (kind === 'expense' || kind === 'payment') d.method = text('method')
  if (!selfId && kind !== 'invoice') d.reference = text('reference')
  if (states[kind]) {
    d.status = selfId ? 'pending' : text('status')
    check(states[kind].includes(d.status), 'Invalid status.')
    if (d.status === 'paid') {
      d.paidDate = text('paidDate')
      check(validDate(d.paidDate), 'Enter the payment date.')
    }
  }
  if (kind === 'claim' && ['approved', 'paid'].includes(d.status)) {
    d.approved = amount(input.approved || d.amount)
    check(minor(d.approved) <= minor(d.amount), 'Approval exceeds the claim.')
  }
  if (kind === 'claim' && d.status === 'rejected') d.reason = text('reason', true, 500)
  if (kind === 'payroll') {
    d.date = d.date.slice(0, 7) + '-01'
    d.earnings = amount(input.earnings)
    d.deductions = amount(input.deductions, true)
    check(
      minor(d.earnings) - minor(d.deductions) === minor(d.amount),
      'Net pay must equal earnings minus deductions.',
    )
  }
  return d
}

export function checkAllocations(rows) {
  const invoices = new Map(
    rows
      .filter((r) => r.kind === 'invoice' && !r.archived)
      .map((r) => [r.id, { ...r, remaining: minor(r.amount) }]),
  )
  for (const p of rows) {
    if (p.archived || p.kind !== 'payment') continue
    for (const a of p.allocations) {
      const invoice = invoices.get(a.invoiceId)
      check(
        invoice && invoice.clientId === p.clientId && invoice.currency === p.currency,
        'Check linked invoices. Remove or reassign their payments before changing the client, currency or archiving.',
      )
      const total = minor(a.amount) + minor(a.tds)
      check(
        total > 0 && total <= invoice.remaining,
        'Allocation plus TDS must be positive and within the outstanding amount.',
      )
      invoice.remaining -= total
    }
  }
}
