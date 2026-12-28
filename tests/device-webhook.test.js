import assert from 'node:assert/strict'
import test from 'node:test'
import { parseHikvisionWebhookPayload } from '../server/hikvisionWebhook.js'

const event = (minor) => ({
  dateTime: '2026-12-28T09:04:18+05:30',
  AccessControllerEvent: { employeeNoString: '7', name: 'Person', subEventType: minor, currentVerifyMode: 'face' },
})

test('reads a successful scan from JSON or a multipart body with a photo', () => {
  const json = JSON.stringify(event(75))
  const multipart = `--b\r\nContent-Type: application/json\r\n\r\n${json}\r\n--b\r\nContent-Type: image/jpeg\r\n\r\n{ÿØ\r\n--b--`
  for (const body of [json, multipart]) {
    const punch = parseHikvisionWebhookPayload(body)
    assert.equal(punch.employeeNo, '7')
    assert.equal(punch.date, '2026-12-28')
    assert.equal(punch.time, '09:04')
    assert.equal(punch.verifyMode, 'Face')
  }
})

test('ignores failed scans, heartbeats and unreadable bodies', () => {
  assert.equal(parseHikvisionWebhookPayload(JSON.stringify(event(76))), null)
  assert.equal(parseHikvisionWebhookPayload('{"eventType":"heartBeat"}'), null)
  assert.equal(parseHikvisionWebhookPayload(''), null)
})
