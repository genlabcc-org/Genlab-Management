/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react'
import { createPortal } from 'react-dom'

/** DOM nodes in the top bar where pages can place their own content: { actions, filters }. */
export const TopbarSlotContext = createContext({})

/**
 * Renders its children inside the top bar while the page is shown.
 * slot="search": right after the profile icon (replaces the general search).
 * slot="filters": after the search. slot="actions": at the right end.
 */
function TopbarActions({ slot = 'actions', children }) {
  const node = useContext(TopbarSlotContext)?.[slot]
  return node ? createPortal(children, node) : null
}

export default TopbarActions
