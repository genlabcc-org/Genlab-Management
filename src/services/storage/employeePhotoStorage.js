import { authenticatedPost } from '../authenticatedPost.js'

export function isDataImageUrl(value) {
  return typeof value === 'string' && /^data:image\/[a-zA-Z0-9+.-]+;base64,/.test(value.trim())
}

/**
 * Uploads a base64 employee photo to the Supabase Storage `employee-photos` bucket
 * and returns its public URL. Falls back to the original data URL if upload fails.
 */
export async function uploadEmployeePhoto(photoValue, employeeKey = 'emp') {
  if (!isDataImageUrl(photoValue)) return photoValue
  try {
    const res = await authenticatedPost('/api/employee-photo', {
      action: 'upload',
      dataUrl: photoValue,
      employeeKey,
    })
    return res?.url || photoValue
  } catch {
    return photoValue
  }
}

/** Best-effort cleanup of an old Supabase Storage employee photo URL. */
export async function deleteEmployeePhoto(photoUrl) {
  if (typeof photoUrl !== 'string' || !photoUrl.includes('/storage/v1/object/public/employee-photos/')) {
    return
  }
  try {
    await authenticatedPost('/api/employee-photo', {
      action: 'delete',
      url: photoUrl,
    })
  } catch {
    /* non-blocking cleanup */
  }
}
