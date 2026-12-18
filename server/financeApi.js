import { createClient } from '@supabase/supabase-js'
import {
  allowed,
  check,
  checkAllocations,
  cleanRecord,
  FinanceError,
  validateFile,
} from './financeRules.js'
import { deriveRows, expenseRows, modules, reportRows } from '../src/pages/Finance/model.js'

async function read(query) {
  const { data, error } = await query
  if (!error) return data
  if (error.code === '23505')
    throw new FinanceError(
      'Duplicate record. Check the invoice number, salary month or previous save.',
      409,
    )
  if (error.code === '40001') throw new FinanceError('Records changed. Refresh and try again.', 409)
  if (['PGRST205', 'PGRST202', '42P01'].includes(error.code))
    throw new FinanceError(
      'Finance tables or save function unavailable. Apply the manual Finance migration to the configured Supabase project.',
      503,
    )
  if (error.code === '42501' || error.code === 'PGRST301' || error.message === 'Invalid API key')
    throw new FinanceError(
      'Finance database access denied. Check the server key and database grants for this project.',
      503,
    )
  throw new FinanceError('Finance database request failed. Please retry.', 503)
}

// Page server-side so Supabase's default result limit never becomes a balance cutoff.
async function all(makeQuery) {
  const rows = []
  for (;;) {
    const page = await read(
      makeQuery()
        .order('id')
        .range(rows.length, rows.length + 499),
    )
    rows.push(...page)
    if (page.length < 500) return rows
  }
}

async function accessFor(db, user, self) {
  const memberships = await read(db.from('finance_access').select('*').eq('uid', user.localId))
  if (!memberships.length) return []
  const profile = await read(db.from('users').select('data').eq('id', user.localId).maybeSingle())
  if (!self && profile?.data.role !== 'admin') return []
  const orgs = await read(
    db
      .from('organizations')
      .select('id,data')
      .in(
        'id',
        memberships.map((m) => m.organization_id),
      ),
  )
  const result = []
  for (const m of memberships) {
    const org = orgs.find((o) => o.id === m.organization_id)
    if (!org) continue
    let employee
    if (m.employee_id) {
      employee = await read(
        db.from('employees').select('email,data').eq('id', m.employee_id).maybeSingle(),
      )
      if (
        !employee ||
        employee.data.status === 'Inactive' ||
        employee.data.organizationId !== org.id ||
        employee.email?.toLowerCase() !== user.email.toLowerCase()
      )
        continue
    }
    const pages = profile?.data.permissions ?? employee?.data.permissions
    result.push({
      ...m,
      name: org.data.name,
      permissions: m.permissions.filter((id) => !Array.isArray(pages) || pages.includes(id)),
    })
  }
  return result.sort(
    (a, b) => a.name.localeCompare(b.name) || a.organization_id.localeCompare(b.organization_id),
  )
}

async function mastersFor(db, org, kind, selfId) {
  const result = { clients: [], employees: [], services: [] }
  const scoped = (table, fields) =>
    db
      .from(table)
      .select('id,' + fields)
      .eq('data->>organizationId', org)
  if (['invoice', 'payment'].includes(kind)) {
    const clients = await all(() =>
      scoped(
        'clients',
        'name:data->>name,display:data->>displayName,company:data->>company,currency:data->>currency',
      ),
    )
    result.clients = clients.map((c) => ({
      id: c.id,
      name: c.display || c.company || c.name || c.id,
      currency: c.currency,
    }))
    if (kind === 'invoice')
      result.services = await all(() =>
        scoped('catalog_items', 'name:data->>service,price:data->>sellingPrice'),
      )
  }
  if (['claim', 'payroll'].includes(kind)) {
    result.employees = await all(() => {
      const q = scoped('employees', 'name:data->>name,code')
      return selfId ? q.eq('id', selfId) : q
    })
  }
  return result
}

function present(rows, kind, access) {
  const active = deriveRows(
    rows,
    new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
  )
  if (kind === 'expense') return expenseRows(active)
  if (kind === 'report') {
    return reportRows(active)
      .filter((r) => !r.archived && (r.kind !== 'payroll' || allowed(access, 'payroll')))
      .map(
        ({
          id,
          kind,
          date,
          party,
          currency,
          amount,
          category,
          project,
          status,
          balance,
          credit,
          tds,
          number,
          source,
        }) => ({
          id,
          kind,
          date,
          party,
          currency,
          amount,
          category,
          project,
          status,
          balance,
          credit,
          tds,
          number,
          source,
        }),
      )
  }
  return active
    .filter((r) => r.kind === kind)
    .map((r) => {
      if (kind === 'invoice' && !allowed(access, 'payment')) {
        return {
          ...r,
          receipts: r.receipts.map(({ date, amount, tds }) => ({ date, amount, tds })),
        }
      }
      return r
    })
}

export async function financeRequest(db, user, body) {
  const { kind, action, id, org } = body
  const self = body.self === true
  check(
    Object.hasOwn(modules, kind) && ['list', 'save', 'archive', 'history', 'file'].includes(action),
    'Unknown finance request.',
  )
  const permitted = (await accessFor(db, user, self)).filter((m) => allowed(m, kind, self))
  // An initial list can use a remembered preference. Never redirect an explicit
  // organization request (especially a write) when the user lacks access.
  const access = org
    ? permitted.find((m) => m.organization_id === org)
    : (permitted.find((m) => m.organization_id === body.preferredOrg) ?? permitted[0])
  check(
    access && (org || action === 'list'),
    'No Finance access for this organization or page. Contact your administrator.',
    403,
  )
  const organization = access.organization_id
  const selfId = self ? access.employee_id : null
  const table = () => db.from('finance_records')
  if (action === 'file' || action === 'history') {
    check(kind !== 'report', 'Reports are read-only.', 403)
    const row = await read(
      table()
        .select(action === 'file' ? 'data,attachment' : 'data')
        .eq('organization_id', organization)
        .eq('id', id)
        .eq('kind', kind)
        .maybeSingle(),
    )
    check(row && (!self || row.data.employeeId === selfId), 'Record unavailable.', 404)
    if (action === 'file') {
      check(row.attachment, 'No document available.', 404)
      return validateFile(row.attachment)
    }
    const history = await read(
      db
        .from('finance_history')
        .select('action,actor,changed_at,snapshot,version')
        .eq('organization_id', organization)
        .eq('record_id', id)
        .order('version', { ascending: false }),
    )
    return self
      ? history
          .filter((h) => h.snapshot.employeeId === selfId)
          .map((h) => ({ ...h, actor: 'Team' }))
      : history
  }

  const write = action !== 'list'
  check(!write || kind !== 'report', 'Reports are read-only.', 403)
  const revision = write
    ? (
        await read(
          db
            .from('finance_history')
            .select('sequence')
            .eq('organization_id', organization)
            .order('sequence', { ascending: false })
            .limit(1),
        )
      )[0]?.sequence || 0
    : 0
  const types = {
    invoice: ['invoice', 'payment'],
    payment: ['invoice', 'payment'],
    expense: ['expense', 'claim'],
    claim: ['claim'],
    payroll: ['payroll'],
    report: [
      'invoice',
      'payment',
      'expense',
      'claim',
      ...(allowed(access, 'payroll') ? ['payroll'] : []),
    ],
  }
  const [entries, masters] = await Promise.all([
    all(() => {
      const q = table()
        .select('id,kind,data,created_at,deleted_at,version')
        .eq('organization_id', organization)
        .in('kind', types[kind])
      return self ? q.eq('data->>employeeId', selfId) : q
    }),
    mastersFor(db, organization, kind, selfId),
  ])
  const rows = entries.map((r) => ({
    ...r.data,
    id: r.id,
    kind: r.kind,
    version: r.version,
    createdAt: r.created_at,
    archived: !!r.deleted_at,
  }))
  if (!write) {
    const result = {
      org: organization,
      organizations: permitted.map((m) => ({ id: m.organization_id, name: m.name })),
      rows: present(rows, kind, access),
      ...masters,
      payroll: allowed(access, 'payroll'),
    }
    if (kind === 'payment')
      result.invoices = present(rows, 'invoice', access)
        .filter((i) => !i.archived)
        .map(({ id, number, date, clientId, currency, balance }) => ({
          id,
          number,
          date,
          clientId,
          currency,
          balance,
        }))
    return result
  }

  const archive = action === 'archive'
  check(
    typeof id === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
    'Invalid record ID.',
  )
  const old = rows.find((r) => r.id === id && r.kind === kind)
  check(
    (old?.version ?? 0) === body.version && !old?.archived && (old || !archive),
    'Record changed. Please refresh.',
    409,
  )
  check(!self || !old || old.status === 'pending', 'Only pending claims can be edited.', 403)
  const file = !archive ? validateFile(body.file) : null
  const data = archive ? {} : cleanRecord(kind, body.data || {}, old, masters, selfId)
  if (file) data.fileName = file.name
  else if (old?.fileName && !body.removeFile) data.fileName = old.fileName
  const next = rows.filter((r) => r.id !== id)
  if (!archive) next.push({ ...data, id, kind })
  checkAllocations(next)
  await read(
    db.rpc('save_finance_record', {
      p_org: organization,
      p_id: id,
      p_kind: kind,
      p_version: body.version,
      p_revision: revision,
      p_data: data,
      p_file: file,
      p_archive: archive,
      p_uid: user.localId,
      p_actor: user.email,
    }),
  )
  return { id }
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
  if (req.body) {
    try {
      return JSON.parse(req.body.toString())
    } catch {
      throw new FinanceError('Invalid request.')
    }
  }
  const parts = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    check(length <= 4450000, 'Request too large.', 413)
    parts.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString())
  } catch {
    throw new FinanceError('Invalid request.')
  }
}

export function financeConfig(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const apiKey = env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY
  check(url, 'Finance server is missing SUPABASE_URL.', 503)
  check(apiKey, 'Finance server is missing FIREBASE_API_KEY.', 503)
  check(
    key && !key.startsWith('sb_publishable_') && key !== env.VITE_SUPABASE_PUBLISHABLE_KEY,
    'Finance needs a server key. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY on the server and restart it.',
    503,
  )
  return { key, url, apiKey }
}

export async function handleFinance(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json')
  try {
    check(req.method === 'POST', 'Use POST.', 405)
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]
    check(token, 'Sign in again.', 401)
    const { key, url, apiKey } = financeConfig(env)
    const response = await fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      },
    )
    const user = response.ok && (await response.json()).users?.[0]
    check(user?.localId && user.email && !user.disabled, 'Session expired. Sign in again.', 401)
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    res.end(JSON.stringify(await financeRequest(db, user, await parseBody(req))))
  } catch (error) {
    res.statusCode = error instanceof FinanceError ? error.status : 500
    res.end(
      JSON.stringify({
        error: error instanceof FinanceError ? error.message : 'Unable to process Finance request.',
      }),
    )
  }
}
