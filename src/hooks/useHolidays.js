import { useMemo } from 'react'
import { subscribeHolidays } from '../services/db/holidaysService.js'
import { useSubscription } from './useSubscription.js'

export function useHolidays(enabled = true) {
  const { data: holidays, loading, error } = useSubscription(enabled ? subscribeHolidays : null)
  const holidayByDate = useMemo(() => new Map(holidays.map((h) => [h.date, h])), [holidays])
  return { holidays, holidayByDate, loading, error }
}
