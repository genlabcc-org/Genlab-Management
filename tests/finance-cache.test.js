import test from 'node:test'
import assert from 'node:assert/strict'
import { createFinanceCache } from '../src/services/financeCache.js'

function setup(self = false) {
  let time = 0
  const calls = []
  const cache = createFinanceCache(
    async (request) => {
      calls.push(request)
      return { org: request.org || request.preferredOrg || 'a', rows: [calls.length] }
    },
    self,
    () => time,
  )
  return {
    cache,
    calls,
    advance: (ms) => {
      time += ms
    },
  }
}

test('prefetch and navigation share a request, revisits hit memory for 30 seconds', async () => {
  const { cache, calls, advance } = setup()
  const pending = cache.load('invoice')
  assert.equal(cache.load('invoice'), pending)
  const result = await pending
  await cache.load('expense')
  advance(29_999)
  assert.equal(cache.peek('invoice'), result)
  assert.equal(await cache.load('invoice'), result)
  assert.equal(calls.length, 2)
  advance(1)
  assert.equal(cache.peek('invoice'), null)
  await cache.load('invoice')
  assert.equal(calls.length, 3)
})

test('separate user, portal and permission scopes never share a workspace', async () => {
  const admin = setup()
  await admin.cache.load('claim')
  for (const next of [setup(), setup(true)]) {
    assert.equal(next.cache.peek('claim'), null)
    await next.cache.load('claim')
    assert.equal(next.calls.length, 1)
  }
  const employee = setup(true)
  await employee.cache.load('claim')
  assert.equal(employee.calls[0].self, true)
  assert.equal(admin.calls[0].self, false)
})

test('a write or refresh drops all dependent lists for the affected organization only', async () => {
  const { cache } = setup()
  let updates = 0
  const off = cache.subscribe(() => updates++)
  for (const kind of ['invoice', 'payment', 'report', 'claim', 'expense', 'payroll']) {
    await cache.load(kind, 'a')
    await cache.load(kind, 'b')
  }
  cache.prefer('b')
  const other = cache.peek('invoice')
  cache.invalidate('a')
  assert.equal(updates, 1)
  assert.equal(cache.revision(), 1)
  for (const kind of ['invoice', 'payment', 'report', 'claim', 'expense', 'payroll']) {
    assert.equal(cache.peek(kind, 'a'), null)
    assert.equal(cache.peek(kind).org, 'b')
  }
  assert.equal(await cache.load('invoice'), other)
  off()
  cache.invalidate('b')
  assert.equal(updates, 1)
})

test('old requests cannot repopulate a list after saving, and errors can be retried', async () => {
  const requests = []
  const cache = createFinanceCache(
    () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    false,
  )
  const obsolete = cache.load('invoice')
  cache.invalidate('a')
  const fresh = cache.load('invoice', 'a')
  requests[1].resolve({ org: 'a', rows: ['new'] })
  await fresh
  requests[0].resolve({ org: 'a', rows: ['old'] })
  assert.equal(await obsolete, null)
  assert.deepEqual(cache.peek('invoice').rows, ['new'])
  const failed = cache.load('payment')
  requests[2].reject(new Error('Denied'))
  await assert.rejects(failed, /Denied/)
  assert.equal(cache.peek('payment'), null)
  const retry = cache.load('payment')
  requests[3].resolve({ org: 'a', rows: [] })
  await retry
  assert.equal(requests.length, 4)
})

test('a fallback from prefetch never redirects an explicit organization selection', async () => {
  const cache = createFinanceCache(async ({ org }) => {
    if (org === 'denied') throw new Error('Denied')
    return { org: 'allowed' }
  }, false)
  cache.prefer('denied')
  const pending = cache.load('invoice')
  const explicit = cache.load('invoice', 'denied')
  assert.equal((await pending).org, 'allowed')
  await assert.rejects(explicit, /Denied/)
  assert.equal(cache.peek('invoice', 'denied'), null)
})
