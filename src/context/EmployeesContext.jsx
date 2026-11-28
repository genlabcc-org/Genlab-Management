/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { SEED_EMPLOYEES } from '../data/employees.js'
import { generateSeedAttendance } from '../data/attendance.js'

/**
 * Employees + attendance store.
 * Frontend-only for now: state is kept in memory and mirrored to localStorage.
 * Swap the setters for API calls when the backend is ready.
 */
const EMPLOYEES_KEY = 'genlab.employees'
const ATTENDANCE_KEY = 'genlab.attendance'

const EmployeesContext = createContext(null)

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback()
  } catch {
    return fallback()
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable — keep in memory */
  }
}

function nextCode(employees) {
  const max = employees.reduce((acc, emp) => {
    const n = Number(String(emp.code).replace(/\D/g, ''))
    return Number.isFinite(n) && n > acc ? n : acc
  }, 0)
  return `GL-${String(max + 1).padStart(3, '0')}`
}

export function EmployeesProvider({ children }) {
  const [employees, setEmployees] = useState(() => load(EMPLOYEES_KEY, () => SEED_EMPLOYEES))
  const [attendance, setAttendance] = useState(() =>
    load(ATTENDANCE_KEY, () => generateSeedAttendance(SEED_EMPLOYEES)),
  )

  useEffect(() => save(EMPLOYEES_KEY, employees), [employees])
  useEffect(() => save(ATTENDANCE_KEY, attendance), [attendance])

  const addEmployee = useCallback(
    (data) => {
      const employee = { ...data, id: crypto.randomUUID(), code: nextCode(employees) }
      setEmployees((prev) => [employee, ...prev])
      return employee
    },
    [employees],
  )

  const updateEmployee = useCallback((id, patch) => {
    setEmployees((prev) => prev.map((emp) => (emp.id === id ? { ...emp, ...patch } : emp)))
  }, [])

  const removeEmployee = useCallback((id) => {
    setEmployees((prev) => prev.filter((emp) => emp.id !== id))
  }, [])

  const updateAttendance = useCallback((date, employeeId, patch) => {
    setAttendance((prev) => ({
      ...prev,
      [date]: {
        ...prev[date],
        [employeeId]: { ...prev[date]?.[employeeId], ...patch },
      },
    }))
  }, [])

  const bulkUpdateAttendance = useCallback((date, employeeIds, buildPatch) => {
    setAttendance((prev) => {
      const day = { ...prev[date] }
      employeeIds.forEach((id) => {
        day[id] = { ...day[id], ...buildPatch(day[id]) }
      })
      return { ...prev, [date]: day }
    })
  }, [])

  const value = useMemo(
    () => ({
      employees,
      attendance,
      addEmployee,
      updateEmployee,
      removeEmployee,
      updateAttendance,
      bulkUpdateAttendance,
    }),
    [employees, attendance, addEmployee, updateEmployee, removeEmployee, updateAttendance, bulkUpdateAttendance],
  )

  return <EmployeesContext.Provider value={value}>{children}</EmployeesContext.Provider>
}

export function useEmployees() {
  const ctx = useContext(EmployeesContext)
  if (!ctx) throw new Error('useEmployees must be used inside EmployeesProvider')
  return ctx
}
