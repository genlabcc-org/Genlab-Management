export const modules = {
  invoice: ['Invoicing', 'invoice', 'finance-invoicing'],
  payment: ['Payments Received', 'payment', 'finance-payments'],
  expense: ['Expenses', 'expense', 'finance-expenses'],
  claim: ['Reimbursements', 'claim', 'finance-reimbursements'],
  payroll: ['Payroll', 'salary record', 'finance-payroll'],
  report: ['Finance reports', 'report', 'finance-reports'],
}
export const currencies = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD']
export const states = {
  expense: ['unpaid', 'paid'],
  claim: ['pending', 'approved', 'rejected', 'paid'],
  payroll: ['unpaid', 'paid'],
}

// Convert decimal inputs to integer minor units before adding or subtracting.
export function minor(value) {
  if (value == null || value === '') return 0
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(String(value))) return NaN
  const [units, fraction = ''] = String(value).split('.')
  return Number(units) * 100 + Number(fraction.padEnd(2, '0'))
}
export const decimal = (value) => (value / 100).toFixed(2)
export const sum = (rows, field = 'amount') => rows.reduce((n, row) => n + minor(row[field]), 0)
export const money = (value, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)

export function deriveRows(records, today) {
  const applied = new Map()
  for (const payment of records) {
    if (payment.kind !== 'payment' || payment.archived) continue
    for (const a of payment.allocations) {
      const list = applied.get(a.invoiceId) || []
      list.push({ ...a, paymentId: payment.id, date: payment.date, reference: payment.reference })
      applied.set(a.invoiceId, list)
    }
  }
  const numbers = new Map(records.filter((r) => r.kind === 'invoice').map((r) => [r.id, r.number]))
  return records.map((row) => {
    if (row.kind === 'invoice') {
      const receipts = applied.get(row.id) || []
      const cash = sum(receipts)
      const tds = sum(receipts, 'tds')
      const due = minor(row.amount) - cash - tds
      const status = due === 0 ? 'paid' : due < minor(row.amount) ? 'partial' : 'unpaid'
      return {
        ...row,
        status,
        receipts,
        cash: decimal(cash),
        tds: decimal(tds),
        balance: decimal(due),
        overdue: due > 0 && !!row.dueDate && row.dueDate < today,
      }
    }
    if (row.kind === 'payment') {
      const credit = minor(row.amount) - sum(row.allocations)
      return {
        ...row,
        credit: decimal(credit),
        tds: decimal(sum(row.allocations, 'tds')),
        status: credit === 0 ? 'allocated' : row.allocations.length ? 'partial' : 'advance',
        allocations: row.allocations.map((a) => ({ ...a, number: numbers.get(a.invoiceId) })),
      }
    }
    return row
  })
}

// A paid claim is projected into expenses with the same ID. There is no second editable cost.
export function expenseRows(records) {
  return records.flatMap((r) => {
    if (r.kind === 'expense') return [{ ...r, source: 'Direct' }]
    if (r.kind !== 'claim' || r.status !== 'paid') return []
    return [
      {
        id: r.id,
        kind: 'expense',
        source: 'Reimbursement',
        party: r.party,
        status: 'paid',
        date: r.paidDate || r.date,
        category: r.category,
        archived: r.archived,
        currency: r.currency,
        amount: r.approved || r.amount,
        paidDate: r.paidDate,
        description: 'Employee reimbursement',
      },
    ]
  })
}

// Include each underlying record once, including in filtered CSV exports.
export function reportRows(rows) {
  const other = rows.filter(
    (r) => r.kind !== 'expense' && !(r.kind === 'claim' && r.status === 'paid'),
  )
  return [...other, ...expenseRows(rows)].filter((r) => !r.archived)
}

export function summary(records) {
  const groups = ['invoice', 'payment', 'expense', 'claim', 'payroll'].map((k) =>
    records.filter((r) => r.kind === k && !r.archived),
  )
  const [invoices, payments, expenses, claims, payroll] = groups
  return {
    Billed: sum(invoices),
    Received: sum(payments),
    Outstanding: sum(invoices, 'balance'),
    Advances: sum(payments, 'credit'),
    TDS: sum(payments, 'tds'),
    Expenses: sum(expenses),
    'Pending claims': sum(claims.filter((r) => r.status === 'pending')),
    'Net payroll': sum(payroll),
  }
}

export function filtered(rows, { query, from, to, status, currency, archived, kind }) {
  const search = query.trim().toLowerCase()
  return rows
    .filter((r) => {
      if (!!r.archived !== archived || (kind && r.kind !== kind)) return false
      if ((from && r.date < from) || (to && r.date > to) || (currency && r.currency !== currency))
        return false
      if (status === 'overdue' ? !r.overdue : status && status !== r.status) return false
      return (
        !search ||
        [
          r.party,
          r.number,
          r.reference,
          r.category,
          r.description,
          r.notes,
          r.project,
          r.source,
          r.fileName,
          r.amount,
          r.date,
          r.method,
          ...(r.allocations?.map((a) => a.number) || []),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search)
      )
    })
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''),
    )
}
