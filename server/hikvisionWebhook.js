/**
 * Reads the scan out of a request the Hikvision terminal sends to /api/hikvision/webhook
 * (HTTP Listening). The body is JSON, or multipart with JSON inside when a photo is attached.
 */

/**
 * Only these access-control minor codes mean the person was SUCCESSFULLY authenticated.
 * Everything else (failed face, fingerprint or card, door events, remote logins...) is ignored
 * so a rejected scan never creates an attendance record.
 *   1  Card pass                 2  Card + password pass
 *   38 Fingerprint pass          40 Card + fingerprint pass
 *   43 Card + FP + password pass 46 Fingerprint + password pass
 *   75 Face authentication pass
 * If the device uses another combined mode, add its pass code here (ignored codes are logged).
 */
const SUCCESS_MINORS = new Set([1, 2, 38, 40, 43, 46, 75])
const loggedIgnoredMinors = new Set()

/**
 * Minor event codes on Hikvision DS-K1T320EFWX (Major 5 = Access Control):
 *  - 75 (0x4b): Face authentication succeeded
 *  - 38 (0x26): Fingerprint matched
 *  - 1  (0x01): Legal card authentication completed
 *  - 21 / 105 / etc.: Door/password/combined verification
 */
function verifyModeFromMinor(minor, currentVerifyMode) {
  if (minor === 75) return 'Face'
  if (minor === 38) return 'Fingerprint'
  if (minor === 1 || minor === 2) return 'Card'
  if (currentVerifyMode) {
    const m = String(currentVerifyMode).toLowerCase()
    if (m.includes('face')) return 'Face'
    if (m.includes('fp') || m.includes('finger')) return 'Fingerprint'
    if (m.includes('card')) return 'Card'
  }
  return 'Biometric'
}

function normalizeEvent(ev) {
  if (!ev) return null
  const empNo =
    ev.employeeNoString ??
    ev.employeeNo ??
    ev.cardNo ??
    ''
  const name = ev.name || ''
  if (!empNo && !name) return null
  const minor = Number(ev.minor ?? ev.subEventType)
  if (!SUCCESS_MINORS.has(minor)) {
    if (Number.isFinite(minor) && !loggedIgnoredMinors.has(minor)) {
      loggedIgnoredMinors.add(minor)
      console.log(
        `[hikvision webhook] Ignoring non-successful event minor=${minor} (e.g. ${name || empNo}) — not counted as attendance`,
      )
    }
    return null
  }

  const rawTime = ev.time || ev.dateTime || ''
  // Example Hikvision ISO timestamp: "2026-11-30T09:04:18+05:30"
  const datePart = rawTime.slice(0, 10)
  const timeMatch = /T(\d{2}:\d{2})/.exec(rawTime)
  const timePart = timeMatch ? timeMatch[1] : ''
  if (!datePart || !timePart) return null

  return {
    employeeNo: String(empNo).trim(),
    name: String(name).trim(),
    date: datePart,
    time: timePart,
    timestamp: rawTime,
    minor,
    verifyMode: verifyModeFromMinor(minor, ev.currentVerifyMode),
    serialNo: ev.serialNo ?? '',
  }
}

/** Returns the balanced {...} starting at `start`, or '' (braces inside strings are ignored). */
function readJsonObject(text, start, maxLength = 64 * 1024) {
  let depth = 0
  let inString = false
  const end = Math.min(text.length, start + maxLength)
  for (let i = start; i < end; i += 1) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i += 1
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return ''
}

/**
 * Finds the attendance event in a pushed message. The device sends plain JSON, or
 * multipart/form-data that may also contain a photo, so each JSON object is read on its own.
 */
export function parseHikvisionWebhookPayload(rawBody = '') {
  let start = rawBody.indexOf('{')
  for (let tries = 0; start !== -1 && tries < 200; tries += 1) {
    const block = readJsonObject(rawBody, start)
    let parsed = null
    if (block) {
      try {
        parsed = JSON.parse(block)
      } catch {
        /* not JSON (e.g. photo bytes) — keep looking */
      }
    }
    if (parsed) {
      const event = parsed.AccessControllerEvent || parsed.AcsEvent || parsed
      const punch = normalizeEvent({ ...event, time: parsed.dateTime || event.time })
      if (punch) return punch
    }
    start = rawBody.indexOf('{', start + (parsed ? block.length : 1))
  }
  return null
}
