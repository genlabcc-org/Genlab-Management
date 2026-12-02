/**
 * Who is who between the app and the attendance device.
 *
 * The only reliable link is the device Person ID saved on the employee (`devicePersonId`).
 * Numbers are never compared numerically ("2" ≠ "GL-002" ≠ "A2"), and a name is only used
 * when it points to exactly one person on BOTH sides. Anything uncertain is left unlinked
 * instead of guessed, because a wrong guess renames or merges two real people.
 *
 * Pure functions: used by the web app and by the server (webhook / cloud sync).
 */

export const normalizeId = (value) => String(value ?? '').trim().toLowerCase()

export const normalizeName = (value) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()

export const sameName = (a, b) => normalizeName(a) !== '' && normalizeName(a) === normalizeName(b)

/** Placeholder names the app gives device users it knows nothing about. */
export const isPlaceholderName = (name) => /^device user #/i.test(String(name ?? '').trim())

/** The employee's device Person ID, or '' when the employee is not linked to the device. */
export const personIdOf = (employee) => String(employee?.devicePersonId ?? '').trim()

/** The one item whose name matches, or null when there are none or several. */
function uniqueByName(items, name, getName = (item) => item.name) {
  if (!normalizeName(name)) return null
  const hits = items.filter((item) => sameName(getName(item), name))
  return hits.length === 1 ? hits[0] : null
}

/**
 * Employee for a device scan ({ employeeNo, name }):
 *  1. exact Person ID;
 *  2. exact employee code typed as the Person ID (e.g. "GL-001");
 *  3. a unique name, only for employees not linked to any Person ID.
 */
export function matchPunchToEmployee(punch, employees = []) {
  const id = normalizeId(punch?.employeeNo)
  if (id) {
    const linked = employees.filter((e) => normalizeId(personIdOf(e)) === id)
    if (linked.length === 1) return linked[0]
    if (linked.length > 1) return null // duplicate link: never pick one at random

    const byCode = employees.filter((e) => !personIdOf(e) && normalizeId(e.code) === id)
    if (byCode.length === 1) return byCode[0]
  }

  const unlinked = employees.filter((e) => !personIdOf(e))
  const byName = uniqueByName(unlinked, punch?.name)
  if (!byName) return null
  // A name match must also be unique among ALL employees, linked or not.
  return uniqueByName(employees, punch?.name) === byName ? byName : null
}

/**
 * Employee to link to a device user during import, or null to create a new employee.
 * `deviceUsers` is the full device list, so a name shared by two device users is not used.
 */
export function findEmployeeForDeviceUser(deviceUser, employees, deviceUsers, claimedIds = new Set()) {
  const free = employees.filter((e) => !claimedIds.has(e.id))
  const id = normalizeId(deviceUser.employeeNo)

  if (id) {
    const linked = free.filter((e) => normalizeId(personIdOf(e)) === id)
    if (linked.length === 1) return { employee: linked[0], how: 'personId' }
    if (linked.length > 1) return { employee: null, how: 'duplicate' }
  }

  const nameOnDevice = deviceUser.name
  if (!normalizeName(nameOnDevice) || isPlaceholderName(nameOnDevice)) {
    return { employee: null, how: 'none' }
  }
  const deviceNameIsUnique = uniqueByName(deviceUsers, nameOnDevice) === deviceUser
  const employee = uniqueByName(employees, nameOnDevice)
  if (deviceNameIsUnique && employee && !personIdOf(employee) && !claimedIds.has(employee.id)) {
    return { employee, how: 'name' }
  }
  return { employee: null, how: 'none' }
}

/**
 * Compares an employee with the device user holding their Person ID.
 * 'match'    — same person, names agree
 * 'renamed'  — app name changed since the last sync; the device should be updated
 * 'conflict' — the device user looks like a different person: change nothing automatically
 */
export function compareWithDeviceUser(employee, deviceUser) {
  const onDevice = deviceUser?.name
  if (!normalizeName(onDevice) || sameName(onDevice, employee.name)) return 'match'
  if (isPlaceholderName(employee.name)) return 'match'
  if (sameName(onDevice, employee.deviceName)) return 'renamed'
  return 'conflict'
}

/** Next free numeric Person ID: one above every pure-number ID already in use. */
export function nextPersonId(employees = [], deviceUsers = []) {
  const used = [
    ...employees.map(personIdOf),
    ...deviceUsers.map((u) => String(u.employeeNo ?? '').trim()),
  ].filter((id) => /^\d+$/.test(id))
  return String(used.reduce((max, id) => Math.max(max, Number(id)), 0) + 1)
}

/** Person IDs used by more than one employee (these must be fixed by a person). */
export function duplicatePersonIds(employees = []) {
  const seen = new Map()
  employees.forEach((e) => {
    const id = normalizeId(personIdOf(e))
    if (id) seen.set(id, (seen.get(id) || 0) + 1)
  })
  return new Set([...seen].filter(([, count]) => count > 1).map(([id]) => id))
}
