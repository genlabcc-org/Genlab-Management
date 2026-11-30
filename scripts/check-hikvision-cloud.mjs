/**
 * Read-only check of the Hikvision cloud (Hik-Connect for Teams OpenAPI).
 * Answers: do the keys work, is the terminal online in the cloud, and can persons,
 * access levels and scan records be read? It never adds, changes or deletes anything.
 *
 *   1. Put these in .env (never in a VITE_ variable — those are public):
 *        HIKCLOUD_APP_KEY=...
 *        HIKCLOUD_SECRET_KEY=...
 *        HIKCLOUD_HOST=https://isgp.hikcentralconnect.com
 *   2. npm run check:hikcloud
 */
import { loadLocalEnv } from '../server/hikvisionCloudSync.js'

loadLocalEnv()
const { HIKCLOUD_APP_KEY: appKey, HIKCLOUD_SECRET_KEY: secretKey } = process.env
const host = (process.env.HIKCLOUD_HOST || 'https://isgp.hikcentralconnect.com').replace(/\/+$/, '')
const MODEL = 'K1T320'

if (!appKey || !secretKey) {
  console.error('Add HIKCLOUD_APP_KEY and HIKCLOUD_SECRET_KEY to .env first.')
  process.exit(1)
}

async function call(base, path, body, token) {
  const res = await fetch(`${base}/api/hccgw/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Token: token } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || String(data.errorCode ?? '') !== '0') {
    throw new Error(`HTTP ${res.status}, code ${data.errorCode ?? 'none'} ${data.message || data.errorMsg || ''}`.trim())
  }
  return data.data ?? {}
}

/** First array found in a response — wrapper names differ between endpoints. */
function firstList(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      const list = firstList(child)
      if (list) return list
    }
  }
  return null
}

let failed = 0
async function step(label, run) {
  try {
    console.log(`✓ ${label}: ${await run()}`)
  } catch (error) {
    failed += 1
    console.log(`✗ ${label}: ${error.message}`)
  }
}

let token = ''
let base = host
await step('Sign in', async () => {
  const data = await call(host, 'platform/v1/token/get', { appKey, secretKey })
  if (!data.accessToken) throw new Error('no access token returned')
  token = data.accessToken
  if (data.areaDomain) base = new URL(data.areaDomain).origin
  // Keys and token only ever go to Hikvision over HTTPS.
  if (!process.env.HIKCLOUD_ALLOW_HTTP && !/^https:\/\/([a-z0-9-]+\.)*hikcentralconnect(ru)?\.com$/.test(base)) {
    token = ''
    throw new Error(`unexpected server address ${base}`)
  }
  return `connected to ${base}`
})

if (token) {
  const read = (path, body) => call(base, path, body, token)

  await step('Terminal in the cloud', async () => {
    const devices = firstList(await read('resource/v1/devices/get', { pageIndex: 1, pageSize: 100 })) || []
    const terminals = devices.filter((d) => `${d.type} ${d.name} ${d.model || ''}`.includes(MODEL))
    if (!terminals.length) {
      throw new Error(
        devices.length
          ? `no ${MODEL} terminal among ${devices.length} device(s): ${devices.map((d) => `${d.name} (${d.type})`).join(', ')}`
          : 'no devices added to this account yet',
      )
    }
    return terminals
      .map((d) => `${d.name} (${d.type}, firmware ${d.version || '?'}, onlineStatus ${d.onlineStatus})`)
      .join('; ')
  })

  await step('Persons', async () => {
    const list = firstList(await read('person/v1/persons/list', { pageIndex: 1, pageSize: 100 })) || []
    return `readable (${list.length} on the first page)`
  })

  await step('Access levels', async () => {
    const list =
      firstList(
        await read('acspm/v1/accesslevel/list', {
          accessLevelSearchRequest: { pageIndex: 1, pageSize: 100, searchCriteria: {} },
        }),
      ) || []
    if (!list.length) throw new Error('none yet — create one that includes the terminal door')
    return `${list.length} found`
  })

  await step('Scan records (last 24 h)', async () => {
    const now = Date.now()
    const list =
      firstList(
        await read('acs/v1/event/certificaterecords/search', {
          pageIndex: 1,
          pageSize: 50,
          beginTime: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
          endTime: new Date(now).toISOString(),
        }),
      ) || []
    return `readable (${list.length} on the first page)`
  })
}

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed — remote employee sync can be built on this account.')
process.exit(failed ? 1 : 0)
