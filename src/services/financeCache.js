// One instance per signed-in user, portal and permission set. Only list results
// live here. Files, history and writes always go directly to the API.
export function createFinanceCache(request, self, now = Date.now) {
  const ttl = 30_000
  const entries = new Map()
  const listeners = new Set()
  let revision = 0
  let preferred = ''
  const key = (kind, org) => JSON.stringify([kind, org])

  function peek(kind, org) {
    const entry = entries.get(key(kind, org || preferred))
    if (entry?.expires > now()) return entry.data
    return null
  }

  function load(kind, org = '') {
    for (const [id, entry] of entries) {
      if (entry.expires <= now()) entries.delete(id)
    }
    const id = key(kind, org || preferred)
    const existing = entries.get(id)
    if (existing?.pending) {
      // A remembered preference can fall back, an explicit selection cannot.
      if (org && !existing.explicit) {
        return existing.pending.then((data) => (data && data.org !== org ? load(kind, org) : data))
      }
      return existing.pending
    }
    const cached = peek(kind, org)
    if (cached) return Promise.resolve(cached)

    const entry = { org: org || preferred, explicit: Boolean(org) }
    entries.set(id, entry)
    entry.pending = request({ action: 'list', kind, self, org, preferredOrg: preferred })
      .then((data) => {
        // A save or archive may have invalidated this request while it ran.
        if (entries.get(id) !== entry) return null
        entries.delete(id)
        const actual = key(kind, data.org)
        if (!entries.get(actual)?.pending) {
          entries.set(actual, { data, org: data.org, expires: now() + ttl })
        }
        if (!preferred) preferred = data.org
        return data
      })
      .catch((error) => {
        if (entries.get(id) === entry) entries.delete(id)
        throw error
      })
    return entry.pending
  }

  return {
    peek,
    load,
    prefer(org) {
      preferred = org || ''
    },
    // Balances, paid claims and reports depend on other registers. Invalidate
    // the whole affected organization, including pending prefetches.
    invalidate(org) {
      for (const [id, entry] of entries) {
        if (!entry.org || entry.org === org) entries.delete(id)
      }
      revision++
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    revision: () => revision,
  }
}
