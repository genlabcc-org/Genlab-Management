import { useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import styles from './ExpandableSearch.module.css'

/** Keeps the text box focused while one of its buttons is pressed, so it does not close first. */
const keepFocus = (event) => event.preventDefault()

/**
 * A search that shows only an icon until clicked, then expands into a text box.
 * It stays open while it has text; it closes again when emptied and left, or with its close button.
 * On phones the icon stays where it is and the text box opens on its own line below.
 * Works controlled (value + onChange) or on its own.
 */
function ExpandableSearch({ value, onChange, placeholder = 'Search', label = 'Search', width = 220 }) {
  const [ownValue, setOwnValue] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef(null)
  const text = value ?? ownValue
  const setText = (next) => (onChange ? onChange(next) : setOwnValue(next))
  const expanded = open || Boolean(text)

  const openSearch = () => {
    setOpen(true)
    // Focus after the box has been rendered open.
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const closeSearch = () => {
    setText('')
    setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <div
      className={`${styles.search} ${expanded ? styles.open : ''}`}
      style={{ '--search-width': `${width}px` }}
    >
      <button
        type="button"
        className={styles.iconBtn}
        onMouseDown={keepFocus}
        onClick={expanded && !text ? closeSearch : openSearch}
        aria-label={label}
        title={label}
        aria-expanded={expanded}
      >
        <Search size={17} />
      </button>
      <div className={styles.box}>
        <input
          ref={inputRef}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeSearch()
          }}
          placeholder={placeholder}
          className={styles.input}
          tabIndex={expanded ? 0 : -1}
          aria-label={label}
        />
        {expanded && (
          <button
            type="button"
            className={styles.close}
            onMouseDown={keepFocus}
            onClick={closeSearch}
            aria-label="Close search"
            title="Close search"
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

export default ExpandableSearch
