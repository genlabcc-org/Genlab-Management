function normalizeOrg(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

/** Whether an announcement is meant for this employee. Used by the app and by the push alerts. */
export function matchesAudience(announcement, employee) {
  const audience = String(announcement?.audience || 'all').trim()
  if (!audience || audience === 'all') return true
  if (!employee) return false
  if (audience.startsWith('org:')) {
    const orgId = audience.slice(4)
    if (employee.organizationId && employee.organizationId === orgId) return true
    const labelKey = normalizeOrg(announcement.audienceLabel)
    return Boolean(labelKey && normalizeOrg(employee.organization) === labelKey)
  }
  if (audience.startsWith('name:')) {
    const targetKey = normalizeOrg(audience.slice(5))
    return Boolean(targetKey && normalizeOrg(employee.organization) === targetKey)
  }
  return true
}
