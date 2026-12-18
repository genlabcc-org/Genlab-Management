import assert from 'node:assert/strict'
import test from 'node:test'
import { allowed, checkAllocations, cleanRecord, validateFile } from '../server/financeRules.js'
import { financeConfig, financeRequest, handleFinance } from '../server/financeApi.js'
import {
  deriveRows,
  expenseRows,
  filtered,
  minor,
  reportRows,
  summary,
} from '../src/pages/Finance/model.js'

const masters = {
  clients: [{ id: 'c', name: 'Client' }],
  employees: [{ id: 'e', name: 'Employee' }],
}
const base = { date: '2026-12-18', currency: 'INR', clientId: 'c', amount: '10000' }
const invoice = { ...base, kind: 'invoice', number: 'INV-1', id: 'i', dueDate: '2026-12-19' }
const receipt = {
  ...base,
  kind: 'payment',
  id: 'p',
  amount: '6000',
  allocations: [{ invoiceId: 'i', amount: '6000', tds: '500' }],
}

test('partial receipts, actual TDS and advance credit stay separate', () => {
  const payment = {
    ...receipt,
    id: 'p2',
    amount: '4000',
    allocations: [{ invoiceId: 'i', amount: '3500', tds: '0' }],
  }
  const rows = [invoice, receipt, payment]
  checkAllocations(rows)
  const saved = deriveRows(rows, '2026-12-22')
  assert.equal(saved[0].status, 'paid')
  assert.equal(saved[0].balance, '0.00')
  assert.equal(saved[0].receipts.length, 2)
  assert.equal(saved[2].credit, '500.00')
  assert.equal(summary(saved).Received, 1000000)
  assert.equal(summary(saved).TDS, 50000)
  const [partial] = deriveRows([invoice, receipt, { ...payment, archived: true }], '2026-12-22')
  assert.equal(partial.balance, '3500.00')
  assert.equal(partial.overdue, true)
  assert.equal(partial.status, 'partial')
  assert.equal(
    deriveRows([invoice, { ...receipt, allocations: [] }], '2026-12-18')[0].status,
    'unpaid',
  )
})

test('one receipt can cover multiple invoices without being counted twice', () => {
  const other = { ...invoice, id: 'second', number: 'INV-2' }
  const payment = {
    ...receipt,
    allocations: [
      { invoiceId: 'i', amount: '3000.10' },
      { invoiceId: 'second', amount: '2999.90' },
    ],
  }
  const rows = [invoice, other, payment]
  checkAllocations(rows)
  const results = summary(deriveRows(rows, '2026-12-18'))
  assert.equal(results.Outstanding, 1400000)
  assert.equal(results.Received, 600000)
  assert.equal(results.Advances, 0)
})

test('reject invalid payment links, excess cash, duplicate allocations and overpayments', () => {
  for (const override of [
    { currency: 'EUR' },
    { archived: true },
    { clientId: 'other' },
    { amount: '6499.99' },
  ]) {
    assert.throws(() => checkAllocations([{ ...invoice, ...override }, receipt]))
  }
  assert.throws(() => cleanRecord('payment', { ...receipt, amount: '5900' }, null, masters))
  assert.throws(() =>
    cleanRecord(
      'payment',
      { ...receipt, allocations: receipt.allocations.concat(receipt.allocations) },
      null,
      masters,
    ),
  )
  assert.throws(() => cleanRecord('payment', { ...receipt, clientId: 'other' }, null, masters))
})

test('self claims cannot change owner or issue approval', () => {
  const claim = cleanRecord(
    'claim',
    { ...base, employeeId: 'other', category: 'Travel', description: 'Taxi', status: 'paid' },
    null,
    masters,
    'e',
  )
  assert.equal(claim.employeeId, 'e')
  assert.equal(claim.status, 'pending')
  assert.throws(() => cleanRecord('claim', { ...claim, status: 'paid' }, null, masters))
  assert.throws(() => cleanRecord('claim', { ...claim, status: 'rejected' }, null, masters))
  const paid = { ...claim, kind: 'claim', status: 'paid', approved: '250', paidDate: '2026-12-19' }
  const rows = [paid, { ...paid, status: 'pending' }, { ...paid, archived: true }]
  assert.equal(summary([...rows, ...expenseRows(rows)]).Expenses, 25000)
  assert.equal(reportRows(rows).length, 2)
  assert.equal(summary(reportRows(rows)).Expenses, 25000)
  assert.throws(() =>
    cleanRecord('claim', { ...claim, employeeId: 'e' }, { ...claim, employeeId: 'other' }, masters),
  )
})

test('salary values and dates use exact decimals and a monthly key', () => {
  const salary = {
    ...base,
    employeeId: 'e',
    earnings: '50000.10',
    deductions: '2500.20',
    amount: '47499.90',
    status: 'unpaid',
  }
  assert.equal(cleanRecord('payroll', salary, null, masters).date, '2026-12-01')
  assert.throws(() => cleanRecord('payroll', { ...salary, amount: '45000' }, null, masters))
  assert.throws(() => cleanRecord('payroll', { ...salary, date: '2026-02-29' }, null, masters))
  for (const value of ['1e6', '-4', '0.123', '123456789012']) assert.ok(Number.isNaN(minor(value)))
})

test('search combines archived, date, status and currency filters', () => {
  const rows = deriveRows(
    [invoice, { ...invoice, id: 'x', archived: true }, { ...invoice, id: 'y', currency: 'USD' }],
    '2026-12-22',
  )
  const filter = {
    query: 'inv',
    archived: false,
    from: '2026-12-18',
    to: '2026-12-18',
    status: 'overdue',
    currency: 'INR',
  }
  assert.deepEqual(
    filtered(rows, filter).map((r) => r.id),
    ['i'],
  )
  assert.deepEqual(
    filtered(rows, { ...filter, archived: true }).map((r) => r.id),
    ['x'],
  )
})

test('document checks reject unsupported and oversized files', () => {
  assert.throws(() =>
    validateFile({ name: 'foo.pdf', dataUrl: 'data:application/pdf;base64,notpdf' }),
  )
  assert.throws(() => validateFile({ name: 'foo.pdf', dataUrl: 'x'.repeat(4200000) }))
  const file = { name: 'proof.pdf', dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK' }
  assert.deepEqual(validateFile(file), file)
})

test('server permission is required even if the browser requests admin or another organization', async () => {
  const access = { employee_id: 'e', permissions: ['finance-reports'] }
  assert.equal(allowed(access, 'payroll', false), false)
  assert.equal(allowed(access, 'report', false), true)
  assert.equal(allowed(access, 'report', true), false)
  assert.equal(allowed(access, 'claim', true), true)
  const db = { from: () => ({ select: () => ({ eq: () => ({ data: [] }) }) }) }
  for (const action of ['list', 'file', 'history', 'save', 'archive']) {
    await assert.rejects(
      financeRequest(
        db,
        { localId: 'u' },
        { action, org: 'other', kind: 'payroll', role: 'admin' },
      ),
      { status: 403 },
    )
  }
  const res = { setHeader() {}, end() {} }
  await handleFinance({ method: 'POST', headers: {} }, res)
  assert.equal(res.statusCode, 401)
})

test('missing server credentials are distinct from database migration errors', async () => {
  const env = { VITE_FIREBASE_API_KEY: 'example', VITE_SUPABASE_URL: 'https://example.invalid' }
  const req = { method: 'POST', headers: { authorization: 'Bearer test' } }
  const res = {
    setHeader() {},
    end(value) {
      this.result = JSON.parse(value)
    },
  }
  await handleFinance(req, res, env)
  assert.equal(res.statusCode, 503)
  assert.match(res.result.error, /SUPABASE_SECRET_KEY/)
  assert.doesNotMatch(res.result.error, /migration/i)
  assert.throws(() => financeConfig({ ...env, SUPABASE_SECRET_KEY: 'sb_publishable_example' }))
  assert.equal(
    financeConfig({ ...env, SUPABASE_SECRET_KEY: 'sb_secret_example' }).key,
    'sb_secret_example',
  )
  assert.equal(financeConfig({ ...env, SUPABASE_SERVICE_ROLE_KEY: 'legacy' }).key, 'legacy')
  const db = { from: () => ({ select: () => ({ eq: () => ({ error: { code: 'PGRST205' } }) }) }) }
  await assert.rejects(
    financeRequest(db, { localId: 'test' }, { action: 'list', kind: 'invoice' }),
    /migration/i,
  )
})

test('initial list respects a permitted organization preference without redirecting explicit requests', async () => {
  const tables = {
    finance_access: ['m', 'g'].map((organization_id) => ({
      organization_id,
      permissions: ['finance-expenses'],
      email: 'test@example.test',
      organization_name: organization_id === 'm' ? 'Mark 9' : 'Genlab',
    })),
    finance_records: [],
  }
  const db = {
    from(table) {
      return {
        select() {
          return this
        },
        eq() {
          return this
        },
        in() {
          return this
        },
        order() {
          return this
        },
        range() {
          return this
        },
        data: tables[table],
        maybeSingle: () => ({ data: { data: { role: 'admin' } } }),
      }
    },
  }
  const list = (params) =>
    financeRequest(
      db,
      { localId: 'test', email: 'test@example.test' },
      { action: 'list', kind: 'expense', ...params },
    )
  assert.equal((await list({})).org, 'g')
  assert.equal((await list({ preferredOrg: 'm' })).org, 'm')
  assert.equal((await list({ preferredOrg: 'other' })).org, 'g')
  await assert.rejects(list({ org: 'other', preferredOrg: 'm' }), { status: 403 })
  await assert.rejects(list({ action: 'save', preferredOrg: 'm' }), { status: 403 })
})
