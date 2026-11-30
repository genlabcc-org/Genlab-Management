import { parseHikvisionWebhookPayload } from '../../server/hikvisionBridge.js'
import { writePunchToFirestore } from '../../server/hikvisionCloudSync.js'

/**
 * Cloud receiver for scans pushed by the Hikvision terminal (HTTP Listening).
 * No bridge or office PC is involved: device → this function → Firestore.
 *
 * Uses web-standard handlers so the raw body can be read whatever its content type
 * (the device sends JSON, or multipart/form-data when a photo is attached).
 */
const json = (body, status = 200) => Response.json(body, { status })

export function GET() {
  return json({
    ok: true,
    service: 'GenLab Hikvision DS-K1T320EFWX Cloud Webhook',
    status: 'listening',
  })
}

export async function POST(request) {
  const expectedToken = process.env.HIKVISION_WEBHOOK_TOKEN
  if (expectedToken) {
    const provided =
      new URL(request.url, 'http://localhost').searchParams.get('token') ||
      request.headers.get('x-hikvision-token')
    if (provided !== expectedToken) {
      return json({ ok: false, error: 'Invalid webhook token' }, 401)
    }
  }

  const punch = parseHikvisionWebhookPayload(await request.text())
  // Heartbeats and events that are not a successful scan: accept so the device stays connected.
  if (!punch) return json({ ok: true, heartbeat: true })

  const { retryable, ...result } = await writePunchToFirestore(punch)
  if (!result.syncedToFirestore) {
    console.error('[hikvision webhook] scan not saved:', result.reason)
    // An error status lets the device send the scan again instead of it being lost.
    if (retryable) return json({ ok: false, error: result.reason }, 503)
  }
  return json({ ok: true, punch, ...result })
}
