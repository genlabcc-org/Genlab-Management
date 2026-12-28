import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * Like useState for the id of the item being viewed, but kept in the address (?task=…), so the
 * phone's Back button closes it.
 */
export function useOpenedId(param) {
  const [searchParams, setSearchParams] = useSearchParams()
  const openedId = searchParams.get(param) || ''

  const setOpenedId = useCallback(
    (id) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (id) next.set(param, id)
          else next.delete(param)
          return next
        },
        { replace: !id },
      ),
    [param, setSearchParams],
  )

  return [openedId, setOpenedId]
}
