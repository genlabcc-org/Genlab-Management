import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { check, FinanceError } from './financeRules.js'

export const EMPLOYEE_PHOTOS_BUCKET = 'employee-photos'
const MAX_PHOTO_BYTES = 3 * 1024 * 1024
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function parseDataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    String(dataUrl || '').trim(),
  )
  check(match, 'Unsupported image format. Use JPEG, PNG, or WebP.')
  const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase()
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  check(buffer.length > 0 && buffer.length <= MAX_PHOTO_BYTES, 'Image must be under 3 MB.')
  return { contentType, ext: MIME_TO_EXT[contentType] || 'jpg', buffer }
}

function sanitizeKey(raw) {
  return String(raw || 'emp')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'emp'
}

export function extractStoragePath(photoUrl) {
  const raw = String(photoUrl || '').trim()
  const marker = `/storage/v1/object/public/${EMPLOYEE_PHOTOS_BUCKET}/`
  const idx = raw.indexOf(marker)
  if (idx === -1) return ''
  return decodeURIComponent(raw.slice(idx + marker.length).split('?')[0])
}

export async function employeePhotoRequest(db, _user, body) {
  const { action } = body || {}

  if (action === 'upload') {
    const { contentType, ext, buffer } = parseDataUrl(body.dataUrl)
    const key = sanitizeKey(body.employeeKey)
    const path = `${key}-${Date.now()}.${ext}`

    const { error } = await db.storage.from(EMPLOYEE_PHOTOS_BUCKET).upload(path, buffer, {
      contentType,
      cacheControl: '31536000',
      upsert: true,
    })
    if (error) {
      throw new FinanceError(error.message || 'Could not upload employee photo.', 502)
    }

    const { data } = db.storage.from(EMPLOYEE_PHOTOS_BUCKET).getPublicUrl(path)
    return { url: data.publicUrl, path }
  }

  if (action === 'delete') {
    const path = extractStoragePath(body.url)
    if (!path) return { ok: true, skipped: true }
    await db.storage.from(EMPLOYEE_PHOTOS_BUCKET).remove([path])
    return { ok: true }
  }

  throw new FinanceError('Unknown photo request.')
}

export function handleEmployeePhoto(req, res, env = process.env) {
  return handleAuthenticatedRequest(req, res, env, employeePhotoRequest)
}
