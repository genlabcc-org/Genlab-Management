import { useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import styles from './ExpandableSearch.module.css'

/**
 * A search that shows only an icon until clicked, then expands into a text box.
 * It stays open while it has text; it closes again when emptied and left.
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

  return (
    <div
      className={`${styles.search} ${expanded ? styles.open : ''}`}
      style={{ '--search-width': `${width}px` }}
    >
      <button
        type="button"
        className={styles.iconBtn}
        onClick={expanded ? () => inputRef.current?.focus() : openSearch}
        aria-label={label}
        title={label}
        aria-expanded={expanded}
      >
        <Search size={17} />
      </button>
      <input
        ref={inputRef}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setText('')
            setOpen(false)
            e.currentTarget.blur()
          }
        }}
        placeholder={placeholder}
        className={styles.input}
        tabIndex={expanded ? 0 : -1}
        aria-label={label}
      />
      {expanded && text && (
        <button
          type="button"
          className={styles.clear}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setText('')
            inputRef.current?.focus()
          }}
          aria-label="Clear search"
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export default ExpandableSearch
