/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useSubscription } from '../hooks/useSubscription.js'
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
} from '../services/db/attendanceService.js'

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

  const value = useMemo(
    () => ({ employees: [...data].sort(byCode), loading, error, ...ACTIONS }),
    [data, loading, error],
  )

  return <EmployeesContext.Provider value={value}>{children}</EmployeesContext.Provider>
}

export function useEmployees() {
  const ctx = useContext(EmployeesContext)
  if (!ctx) throw new Error('useEmployees must be used inside EmployeesProvider')
  return ctx
}
