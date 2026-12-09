function clientNamesSet(client) {
  return new Set(
    [client?.displayName, client?.clientName, client?.companyName, client?.company, client?.name]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean),
  )
}

function appendToMap(map, key, item) {
  const list = map.get(key) || []
  list.push(item)
  map.set(key, list)
}

/**
 * Groups formal project records by their linked `clientId`.
 */
export function groupProjectsByClient(projects = []) {
  const map = new Map()
  projects.forEach((proj) => {
    if (!proj?.clientId) return
    appendToMap(map, proj.clientId, proj)
  })
  return map
}

/**
 * Groups Services / Product Catalog entries by onboarded client (`clientId` or
 * exact client/company name match when `clientId` was not stored).
 */
export function groupCatalogItemsByClient(clients = [], catalogItems = []) {
  const map = new Map()
  const clientById = new Map(clients.map((c) => [c.id, c]))

  catalogItems.forEach((item) => {
    let targetClientId = item?.clientId && clientById.has(item.clientId) ? item.clientId : ''

    if (!targetClientId) {
      const itemName = String(item?.name || '')
        .trim()
        .toLowerCase()
      if (itemName) {
        const matches = clients.filter((c) => clientNamesSet(c).has(itemName))
        if (matches.length === 1) {
          targetClientId = matches[0].id
        } else if (matches.length > 1 && item.organizationId) {
          const orgMatch = matches.find((c) => c.organizationId === item.organizationId)
          targetClientId = (orgMatch || matches[0]).id
        } else if (matches.length > 1) {
          targetClientId = matches[0].id
        }
      }
    }

    if (!targetClientId) return
    appendToMap(map, targetClientId, item)
  })

  return map
}
