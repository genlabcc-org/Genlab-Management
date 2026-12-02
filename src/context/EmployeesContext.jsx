/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useSubscription } from '../hooks/useSubscription.js'
import { toISODate } from '../utils/date.js'
import { groupPunches, punchKey } from '../utils/devicePunches.js'
import {
  compareWithDeviceUser,
  findEmployeeForDeviceUser,
  isPlaceholderName,
  nextPersonId,
  normalizeId,
  personIdOf,
} from '../utils/personIdentity.js'
import {
  createEmployee,
  createEmployeeOnce,
  deleteEmployee,
  findEmployeeByPersonId,
  listEmployeesOnce,
  subscribeEmployees,
  updateEmployee,
} from '../services/db/employeesService.js'
import {
  clearAttendance,
  saveAttendance,
  saveAttendanceBatch,
  saveDevicePunches,
} from '../services/db/attendanceService.js'
import {
  canReachDevice,
  loadDeviceConfig,
  matchPunchToEmployee,
  pollLatestDevicePunches,
  pushSingleEmployeeToHikvision,
} from '../services/hikvisionService.js'

/**
 * Employees live in Firestore (`employees` collection) and stay in sync in real time.
 * Attendance is read per page with the hooks in hooks/useAttendance.js;
 * the write helpers are exposed here so pages have one place to call.
 */
const EmployeesContext = createContext(null)

/**
 * Runs `task` with a browser-wide lock, so two tabs never import from the device at the
 * same time (that created the same people twice). Falls back to running directly.
 */
function runExclusive(task) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('genlab-device-import', task)
  }
  return task()
}

const byCode = (a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true })

const ACTIONS = {
  addEmployee: createEmployee,
  updateEmployee,
  removeEmployee: deleteEmployee,
  saveAttendance,
  clearAttendance,
  saveAttendanceBatch,
}

export function EmployeesProvider({ children }) {
  const { isAuthenticated } = useAuth()
  // Only listen while someone is signed in — Firestore rules reject anonymous reads.
  const { data, loading, error } = useSubscription(isAuthenticated ? subscribeEmployees : null)
  const [lastLivePunch, setLastLivePunch] = useState(null)
  const seenPunchKeysRef = useRef(new Set())
  const pendingPunchesRef = useRef(new Map())
  const polledOnceRef = useRef(false)

  const employees = useMemo(() => [...data].sort(byCode), [data])

  /** Next unused numeric Person ID. New device users are created, never overwritten. */
  const getNextPersonId = useCallback(() => nextPersonId(employees), [employees])

  /**
   * Matches device scans to employees and merges them into Firestore.
   * Rejects when the save fails, so callers can retry.
   */
  const ingestDevicePunches = useCallback(
    async (punches = []) => {
      const { groups, matchedPunches, latestMatched } = groupPunches(punches, (punch) =>
        punch.employeeId
          ? employees.find((e) => e.id === punch.employeeId)
          : matchPunchToEmployee(punch, employees),
      )
      const updatedRecords = groups.length ? await saveDevicePunches(groups) : 0
      const dates = [...new Set(groups.map((g) => g.date))].sort().reverse()
      return { matchedPunches, updatedRecords, dates, latestMatched }
    },
    [employees],
  )

  const importInFlightRef = useRef(null)

  /**
   * Imports all existing users and attendance punches from the Hikvision DS-K1T320EFWX into Supabase:
   *  1. Creates missing employees from device users / punch logs (serialized to prevent duplicates).
   *  2. Links existing employees' devicePersonId, photoURL, and biometric enrollment counts.
   *  3. Ingests all historical and current attendance punches across all dates.
   */
  const importAllDeviceData = useCallback(({ users = [], punches = [] }) => {
    if (importInFlightRef.current) return importInFlightRef.current

    const run = async () => {
      const workingEmployees = await listEmployeesOnce().catch(() => [...employees])
      let importedEmployees = 0
      let linkedEmployees = 0

      // First, send queued changes (added or edited away from the office) to the device.
      const cfg = loadDeviceConfig()
      if (canReachDevice(cfg)) {
        for (const emp of workingEmployees) {
          if (!emp.deviceSyncPending || !personIdOf(emp) || emp.deviceConflict) continue
          try {
            await pushSingleEmployeeToHikvision(cfg, emp, { faceBase64: emp.pendingFaceBase64 || '' })
            const patch = {
              deviceSyncPending: false,
              pendingFaceBase64: '',
              deviceName: emp.name,
              deviceConflict: null,
            }
            await updateEmployee(emp.id, patch)
            Object.assign(emp, patch)
          } catch (err) {
            if (err.conflict) {
              // The ID belongs to someone else on the device: stop and let a person decide.
              const patch = { deviceSyncPending: false, deviceConflict: { nameOnDevice: err.nameOnDevice } }
              await updateEmployee(emp.id, patch).catch(() => {})
              Object.assign(emp, patch)
            }
            /* otherwise the device is unreachable right now: keep it queued */
          }
        }
      }

      // Build combined directory of device users from both UserInfo and AcsEvent logs
      const userMap = new Map()
      users.forEach((u) => {
        const key = String(u.employeeNo || u.name || '').trim()
        if (!key) return
        userMap.set(key, {
          fromPersonList: true,
          employeeNo: String(u.employeeNo || '').trim(),
          name: String(u.name || '').trim(),
          photoURL: String(u.photoURL || '').trim(),
          numOfFace: Number(u.numOfFace ?? 0),
          numOfFP: Number(u.numOfFP ?? 0),
          numOfCard: Number(u.numOfCard ?? 0),
        })
      })
      punches.forEach((p) => {
        const key = String(p.employeeNo || p.name || '').trim()
        if (!key || userMap.has(key)) return
        userMap.set(key, {
          employeeNo: String(p.employeeNo || '').trim(),
          name: String(p.name || '').trim(),
          numOfFace: p.verifyMode === 'Face' ? 1 : 0,
          numOfFP: p.verifyMode === 'Fingerprint' ? 1 : 0,
          numOfCard: p.verifyMode === 'Card' ? 1 : 0,
        })
      })

      // Earliest punch date per person so joinDate is accurate
      const earliestDateByPerson = new Map()
      punches.forEach((p) => {
        const key = String(p.employeeNo || p.name || '').trim()
        if (!key || !p.date) return
        const prev = earliestDateByPerson.get(key)
        if (!prev || p.date < prev) earliestDateByPerson.set(key, p.date)
      })

      const claimedEmployeeIds = new Set()
      const deviceUsers = [...userMap.values()]
      let conflicts = 0

      for (const devUser of deviceUsers) {
        const devNo = String(devUser.employeeNo || '').trim()
        const { employee: existing, how } = findEmployeeForDeviceUser(
          devUser,
          workingEmployees,
          deviceUsers,
          claimedEmployeeIds,
        )

        if (how === 'duplicate') {
          conflicts += 1 // two employees share this Person ID: a person must fix it
          continue
        }

        if (existing) {
          claimedEmployeeIds.add(existing.id)
          const relation = how === 'name' ? 'match' : compareWithDeviceUser(existing, devUser)
          const patch = {}

          if (how === 'name') patch.devicePersonId = devNo
          if (relation === 'conflict') {
            // Same Person ID, different person: never rename either side automatically.
            conflicts += 1
            if (existing.deviceConflict?.nameOnDevice !== devUser.name) {
              patch.deviceConflict = { nameOnDevice: devUser.name }
            }
          } else {
            if (existing.deviceConflict) patch.deviceConflict = null
            // Only a placeholder name is ever replaced by the device's name.
            if (devUser.name && isPlaceholderName(existing.name)) patch.name = devUser.name
            if (relation === 'match' && devUser.name && existing.deviceName !== devUser.name) {
              patch.deviceName = devUser.name
            }
            if (relation === 'renamed' && !existing.deviceSyncPending) patch.deviceSyncPending = true
            if (devUser.photoURL && (!existing.photoURL || existing.photoURL.includes('hpc-ind-prod-s3'))) {
              patch.photoURL = devUser.photoURL
            }
            ;['numOfFace', 'numOfFP', 'numOfCard'].forEach((field) => {
              if (devUser[field] && existing[field] !== devUser[field]) patch[field] = devUser[field]
            })
          }

          if (Object.keys(patch).length) {
            await updateEmployee(existing.id, patch)
            Object.assign(existing, patch)
            linkedEmployees += 1
          }
          continue
        }

        // Unknown device user: add them, unless their ID is already used by an employee.
        const idInUse =
          devNo && workingEmployees.some((e) => normalizeId(personIdOf(e)) === normalizeId(devNo))
        // Only people in the device's person list become employees. A Person ID seen only in
        // scan history (e.g. someone deleted after scanning) is not created as "Device User #…".
        if (idInUse || !devUser.fromPersonList) continue
        // Another tab or device may have created them a moment ago: check the database again.
        if (devNo && (await findEmployeeByPersonId(devNo))) continue

        const displayName = devUser.name || `Device User #${devNo || workingEmployees.length + 1}`
        const slug =
          displayName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '.')
            .replace(/^\.+|\.+$/g, '') || `user.${devNo || Date.now()}`
        const email = `${slug}${devNo ? `.${devNo}` : ''}@genlab.io`
        const joinDate = earliestDateByPerson.get(String(devNo || devUser.name || '').trim()) || toISODate()

        const created = await createEmployeeOnce({
          name: displayName,
          email,
          phone: '',
          department: 'Operations',
          role: 'Team Member',
          type: 'Full-time',
          location: 'Office',
          joinDate,
          status: 'Active',
          devicePersonId: devNo,
          deviceName: devUser.name || '',
          ...(devUser.photoURL ? { photoURL: devUser.photoURL } : {}),
          numOfFace: devUser.numOfFace || 0,
          numOfFP: devUser.numOfFP || 0,
          numOfCard: devUser.numOfCard || 0,
        })
        if (!created) continue // another tab or device created them at the same moment
        workingEmployees.push(created)
        claimedEmployeeIds.add(created.id)
        importedEmployees += 1
      }

      // Now ingest all punches using workingEmployees (which includes newly created employees)
      const { groups, matchedPunches } = groupPunches(punches, (punch) =>
        matchPunchToEmployee(punch, workingEmployees),
      )
      const updatedRecords = groups.length ? await saveDevicePunches(groups) : 0
      const dates = [...new Set(groups.map((g) => g.date))].sort().reverse()
      return {
        importedEmployees,
        linkedEmployees,
        conflicts,
        matchedPunches,
        updatedRecords,
        dates,
      }
    }

    importInFlightRef.current = runExclusive(run).finally(() => {
      importInFlightRef.current = null
    })
    return importInFlightRef.current
  }, [employees])

  // Optional office-network poller. Off-network, scans arrive through the cloud webhook
  // and reach every screen via the normal Firestore listeners, so nothing is polled.
  useEffect(() => {
    if (!isAuthenticated || loading || !employees.length) return undefined

    let cancelled = false
    let running = false

    const poll = async () => {
      const cfg = loadDeviceConfig()
      if (running || !canReachDevice(cfg)) return
      running = true
      try {
        const recent = await pollLatestDevicePunches(cfg)
        if (cancelled) return

        // Scans whose save failed earlier stay pending until a save succeeds.
        const pending = pendingPunchesRef.current
        recent.forEach((p) => {
          const key = punchKey(p)
          if (!seenPunchKeysRef.current.has(key)) pending.set(key, p)
        })

        const ready = [...pending.values()].filter((p) => matchPunchToEmployee(p, employees))
        if (ready.length) {
          const { latestMatched } = await ingestDevicePunches(ready)
          ready.forEach((p) => {
            seenPunchKeysRef.current.add(punchKey(p))
            pending.delete(punchKey(p))
          })
          if (polledOnceRef.current && latestMatched && !cancelled) {
            setLastLivePunch({ ...latestMatched, at: Date.now() })
          }
        }
        polledOnceRef.current = true
      } catch {
        /* save failed — the scans stay pending and are retried on the next poll */
      } finally {
        running = false
      }
    }

    poll()
    const timer = setInterval(poll, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [isAuthenticated, loading, employees, ingestDevicePunches])

  const value = useMemo(
    () => ({
      employees,
      loading,
      error,
      ...ACTIONS,
      getNextPersonId,
      ingestDevicePunches,
      importAllDeviceData,
      lastLivePunch,
    }),
    [
      employees,
      loading,
      error,
      getNextPersonId,
      ingestDevicePunches,
      importAllDeviceData,
      lastLivePunch,
    ],
  )

  return <EmployeesContext.Provider value={value}>{children}</EmployeesContext.Provider>
}

export function useEmployees() {
  const ctx = useContext(EmployeesContext)
  if (!ctx) throw new Error('useEmployees must be used inside EmployeesProvider')
  return ctx
}
