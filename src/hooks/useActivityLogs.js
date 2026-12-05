import { useEffect, useState } from 'react'
import { subscribeActivityLogs } from '../services/db/activityLogsService.js'
import { dbErrorMessage } from '../utils/dbError.js'

export function useActivityLogs() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const unsub = subscribeActivityLogs(
      (rows) => {
        setLogs(rows)
        setLoading(false)
        setError('')
      },
      (err) => {
        setError(dbErrorMessage(err))
        setLoading(false)
      },
    )
    return unsub
  }, [])

  return { logs, loading, error }
}
