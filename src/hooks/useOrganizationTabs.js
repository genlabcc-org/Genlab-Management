import { useCallback, useMemo } from 'react'
import { useOrganizations } from './useOrganizations.js'

/**
 * Tabs for filtering employees by company: "All", every organization, and any company name that
 * is written on an employee but has no organization of its own. `matchesOrg(employee, tab)`
 * tells whether an employee belongs under a tab.
 */
export function useOrganizationTabs(employees) {
  const { organizations } = useOrganizations()

  const organizationById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const organizationTabs = useMemo(() => {
    const opts = [{ value: 'all', label: 'All' }]
    const seenNames = new Set()
    organizations.forEach((org) => {
      opts.push({ value: org.id, label: org.name })
      if (org.name) seenNames.add(String(org.name).trim().toLowerCase())
    })
    employees.forEach((emp) => {
      const name = String(emp.organization || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (seenNames.has(key)) return
      seenNames.add(key)
      opts.push({ value: `name:${key}`, label: name })
    })
    return opts
  }, [organizations, employees])

  const matchesOrg = useCallback(
    (emp, orgVal) => {
      if (orgVal === 'all') return true
      if (!emp) return false
      if (orgVal.startsWith('name:')) {
        return String(emp.organization || '').trim().toLowerCase() === orgVal.slice(5)
      }
      if (emp.organizationId && emp.organizationId === orgVal) return true
      const orgName = String(organizationById[orgVal]?.name || '').trim().toLowerCase()
      return Boolean(orgName && String(emp.organization || '').trim().toLowerCase() === orgName)
    },
    [organizationById],
  )

  return { organizationTabs, matchesOrg }
}
