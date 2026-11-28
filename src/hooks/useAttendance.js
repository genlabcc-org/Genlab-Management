import { useCallback, useMemo } from 'react'
import {
  subscribeAttendanceByDate,
  subscribeAttendanceByEmployee,
} from '../services/db/attendanceService.js'
import { useSubscription } from './useSubscription.js'

/** Attendance for one day, as a map of employeeId → record. */
export function useAttendanceByDate(date) {
  const subscribe = useCallback(
    (onData, onError) => subscribeAttendanceByDate(date, onData, onError),
    [date],
  )
  const { data, loading, error } = useSubscription(subscribe)
  const records = useMemo(
    () => Object.fromEntries(data.map((record) => [record.employeeId, record])),
    [data],
  )
  return { records, loading, error }
}

/** Every attendance record for one employee, newest first. */
export function useEmployeeAttendance(employeeId) {
  const subscribe = useCallback(
    (onData, onError) => subscribeAttendanceByEmployee(employeeId, onData, onError),
    [employeeId],
  )
  const { data, loading, error } = useSubscription(employeeId ? subscribe : null)
  const records = useMemo(() => [...data].sort((a, b) => (a.date < b.date ? 1 : -1)), [data])
  return { records, loading, error }
}
