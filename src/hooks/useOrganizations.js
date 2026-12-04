import { useEffect, useState } from 'react'
import { subscribeOrganizations } from '../services/db/organizationsService.js'
import { dbErrorMessage } from '../utils/dbError.js'

export function useOrganizations() {
  const [organizations, setOrganizations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const unsub = subscribeOrganizations(
      (rows) => {
        setOrganizations(rows)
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

  return { organizations, loading, error }
}
