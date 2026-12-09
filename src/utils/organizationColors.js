export const ORG_TAG_TONES = [
  'orgBlue',
  'orgEmerald',
  'orgPurple',
  'orgAmber',
  'orgRose',
  'orgTeal',
  'orgIndigo',
  'orgOrange',
  'orgCyan',
  'orgCrimson',
]

const PINNED_ORG_TONES = {
  genlab: 'orgEmerald',
  mark9: 'orgOrange',
}

const PINNED_TONE_VALUES = new Set(Object.values(PINNED_ORG_TONES))

function normalizeOrgKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

function pinnedToneFor(org) {
  const key = normalizeOrgKey(org?.name ?? org)
  return key && PINNED_ORG_TONES[key] ? PINNED_ORG_TONES[key] : ''
}

function matchesOrg(org, organizationId, lowerName) {
  if (organizationId && org.id === organizationId) return true
  if (lowerName && String(org.name || '').trim().toLowerCase() === lowerName) return true
  return false
}

function hashName(name) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return hash
}

/**
 * Resolves a deterministic, distinct Badge tone for an organization.
 * Honors pinned organization tones (such as Mark9 -> orgOrange) first, then assigns
 * remaining palette tones in creation order without colliding with pinned tones.
 */
export function getOrganizationTone({
  organizationId = '',
  organizationName = '',
  organizations = [],
} = {}) {
  const cleanName = String(organizationName || '').trim()
  if (!organizationId && !cleanName) return 'neutral'

  const lowerName = cleanName.toLowerCase()
  const matchedOrg =
    Array.isArray(organizations) && organizations.length > 0
      ? organizations.find((org) => matchesOrg(org, organizationId, lowerName)) || null
      : null

  const pinned = pinnedToneFor(matchedOrg?.name || cleanName)
  if (pinned) return pinned

  if (Array.isArray(organizations) && organizations.length > 0) {
    const reserved = new Set(organizations.map((org) => pinnedToneFor(org)).filter(Boolean))
    const availableTones = ORG_TAG_TONES.filter((tone) => !reserved.has(tone))
    const palette = availableTones.length ? availableTones : ORG_TAG_TONES

    const unpinnedOrdered = organizations
      .filter((org) => !pinnedToneFor(org))
      .sort((a, b) => {
        const diff = (a.createdAt || 0) - (b.createdAt || 0)
        if (diff !== 0) return diff
        const nameDiff = String(a.name || '').localeCompare(String(b.name || ''))
        if (nameDiff !== 0) return nameDiff
        return String(a.id || '').localeCompare(String(b.id || ''))
      })

    const index = unpinnedOrdered.findIndex((org) => matchesOrg(org, organizationId, lowerName))
    if (index >= 0) {
      return palette[index % palette.length]
    }
  }

  const fallbackTones = ORG_TAG_TONES.filter((tone) => !PINNED_TONE_VALUES.has(tone))
  return fallbackTones[hashName(lowerName || organizationId) % fallbackTones.length]
}
