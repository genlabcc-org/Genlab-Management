import { useCallback, useMemo } from 'react'
import { ATTENDED } from '../constants/attendance.js'
import {
  subscribeAllAttendance,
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

/** All attendance records across all dates, grouped by date (newest date first). */
export function useAllAttendance() {
  const { data, loading, error } = useSubscription(subscribeAllAttendance)

  const { allRecords, byDate, dateList } = useMemo(() => {
    const sorted = [...data]
      .filter((r) => r.date && r.status)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1
        return (a.checkIn || '').localeCompare(b.checkIn || '')
      })

    const map = new Map()
    sorted.forEach((rec) => {
      if (!map.has(rec.date)) {
        map.set(rec.date, {
          date: rec.date,
          records: [],
          attended: 0,
          present: 0,
          late: 0,
          leave: 0,
          absent: 0,
        })
      }
      const entry = map.get(rec.date)
      entry.records.push(rec)
      if (ATTENDED.includes(rec.status)) entry.attended += 1
      if (rec.status === 'present') entry.present += 1
      if (rec.status === 'late') entry.late += 1
      if (rec.status === 'leave') entry.leave += 1
      if (rec.status === 'absent') entry.absent += 1
    })

    const dates = [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1))
    const byDateObj = Object.fromEntries(
      dates.map((d) => [d.date, Object.fromEntries(d.records.map((r) => [r.employeeId, r]))]),
    )

    return {
      allRecords: sorted,
      byDate: byDateObj,
      dateList: dates,
    }
  }, [data])

  return { allRecords, byDate, dateList, loading, error }
}
