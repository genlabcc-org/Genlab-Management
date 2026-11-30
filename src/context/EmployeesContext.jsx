/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useSubscription } from '../hooks/useSubscription.js'
import { toISODate } from '../utils/date.js'
import { groupPunches, punchKey } from '../utils/devicePunches.js'
import {
  createEmployee,
  deleteEmployee,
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
  isBridgeAvailable,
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

  const getNextPersonId = useCallback(() => {
    const maxId = employees.reduce((max, emp) => {
      const pDigits = String(emp.devicePersonId || '').replace(/\D/g, '')
      const cDigits = String(emp.code || '').replace(/\D/g, '')
      const pNum = pDigits ? Number(pDigits) : 0
      const cNum = cDigits ? Number(cDigits) : 0
      return Math.max(max, pNum, cNum)
    }, 0)
    return String(maxId + 1)
  }, [employees])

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

  /**
   * Imports all existing users and attendance punches from the Hikvision DS-K1T320EFWX into Firestore:
   *  1. Creates missing employees in Firestore from device users / punch logs.
   *  2. Links existing employees' devicePersonId and biometric enrollment counts.
   *  3. Ingests all historical and current attendance punches across all dates.
   */
  const importAllDeviceData = useCallback(
    async ({ users = [], punches = [] }) => {
      const workingEmployees = [...employees]
      let importedEmployees = 0
      let linkedEmployees = 0

      // First, push any employees that were added from outside the office (`deviceSyncPending: true`) to the physical terminal
      const cfg = loadDeviceConfig()
      if (isBridgeAvailable(cfg) && cfg.ip && cfg.password) {
        for (const emp of workingEmployees) {
          if (emp.deviceSyncPending) {
            try {
              await pushSingleEmployeeToHikvision(cfg, emp, {
                faceBase64: emp.pendingFaceBase64 || '',
              })
              await updateEmployee(emp.id, {
                deviceSyncPending: false,
                pendingFaceBase64: '',
              })
              emp.deviceSyncPending = false
            } catch {
              /* terminal not reachable on current connection; keep queued in DB */
            }
          }
        }
      }

      // Build combined directory of device users from both UserInfo and AcsEvent logs
      const userMap = new Map()
      users.forEach((u) => {
        const key = String(u.employeeNo || u.name || '').trim()
        if (!key) return
        userMap.set(key, {
          employeeNo: String(u.employeeNo || '').trim(),
          name: String(u.name || '').trim(),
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

      for (const devUser of userMap.values()) {
        const devNo = String(devUser.employeeNo || '').trim()
        const devNameLower = String(devUser.name || '').trim().toLowerCase()

        // Find an unclaimed employee matching this exact device user
        let existing = null
        if (devNo) {
          existing = workingEmployees.find(
            (emp) =>
              !claimedEmployeeIds.has(emp.id) &&
              emp.devicePersonId &&
              String(emp.devicePersonId).trim().toLowerCase() === devNo.toLowerCase(),
          )
        }
        if (!existing && devNameLower) {
          existing = workingEmployees.find(
            (emp) =>
              !claimedEmployeeIds.has(emp.id) &&
              (!emp.devicePersonId || String(emp.devicePersonId).trim() === devNo) &&
              emp.name?.trim().toLowerCase() === devNameLower,
          )
        }
        if (!existing && devNo) {
          existing = workingEmployees.find((emp) => {
            if (claimedEmployeeIds.has(emp.id)) return false
            if (emp.devicePersonId && String(emp.devicePersonId).trim()) return false
            const codeDigits = String(emp.code || '').replace(/\D/g, '')
            const devDigits = devNo.replace(/\D/g, '')
            return Boolean(codeDigits && devDigits && Number(codeDigits) === Number(devDigits))
          })
        }

        if (existing) {
          claimedEmployeeIds.add(existing.id)
          const shouldUpdateName =
            devUser.name &&
            (!existing.name || existing.name.startsWith('Device User #'))
          const needsUpdate =
            shouldUpdateName ||
            (devNo && existing.devicePersonId !== devNo) ||
            (devUser.numOfFace && existing.numOfFace !== devUser.numOfFace) ||
            (devUser.numOfFP && existing.numOfFP !== devUser.numOfFP)
          if (needsUpdate) {
            const patch = {
              ...(shouldUpdateName ? { name: devUser.name } : {}),
              devicePersonId: devNo || existing.devicePersonId || '',
              numOfFace: devUser.numOfFace ?? existing.numOfFace ?? 0,
              numOfFP: devUser.numOfFP ?? existing.numOfFP ?? 0,
              numOfCard: devUser.numOfCard ?? existing.numOfCard ?? 0,
            }
            await updateEmployee(existing.id, patch)
            Object.assign(existing, patch)
            linkedEmployees += 1
          }
        } else {
          const displayName =
            devUser.name || `Device User #${devNo || workingEmployees.length + 1}`
          const slug =
            displayName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '.')
              .replace(/^\.+|\.+$/g, '') || `user.${devNo || Date.now()}`
          const idSuffix = devNo ? `.${devNo}` : ''
          const email = `${slug}${idSuffix}@genlab.io`
          const personKey = String(devNo || devUser.name || '').trim()
          const joinDate = earliestDateByPerson.get(personKey) || toISODate()

          const created = await createEmployee({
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
            numOfFace: devUser.numOfFace || 0,
            numOfFP: devUser.numOfFP || 0,
            numOfCard: devUser.numOfCard || 0,
          })
          workingEmployees.push(created)
          claimedEmployeeIds.add(created.id)
          importedEmployees += 1
        }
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
        matchedPunches,
        updatedRecords,
        dates,
      }
    },
    [employees],
  )

  // Optional office-network poller. Off-network, scans arrive through the cloud webhook
  // and reach every screen via the normal Firestore listeners, so nothing is polled.
  useEffect(() => {
    if (!isAuthenticated || loading || !employees.length) return undefined

    let cancelled = false
    let running = false

    const poll = async () => {
      const cfg = loadDeviceConfig()
      if (running || !isBridgeAvailable(cfg) || !cfg.ip || !cfg.password) return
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
