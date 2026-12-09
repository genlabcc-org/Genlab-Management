import { Building2 } from 'lucide-react'
import { getOrganizationTone } from '../../../utils/organizationColors.js'
import Badge from '../Badge/Badge.jsx'

/**
 * Displays an organization pill badge with a consistent per-organization color.
 */
function OrganizationBadge({
  organizationId = '',
  organizationName = '',
  organizations = [],
  showIcon = true,
  fallback = 'Unassigned',
  className = '',
}) {
  const cleanName = String(organizationName || '').trim()
  const tone = getOrganizationTone({
    organizationId,
    organizationName: cleanName,
    organizations,
  })

  return (
    <Badge
      tone={tone}
      icon={showIcon ? Building2 : undefined}
      className={className}
    >
      {cleanName || fallback}
    </Badge>
  )
}

export default OrganizationBadge
