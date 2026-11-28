import { Search, X } from 'lucide-react'
import styles from './SearchInput.module.css'

function SearchInput({ value, onChange, placeholder = 'Search', className = '' }) {
  return (
    <label className={`${styles.search} ${className}`}>
      <Search size={16} className={styles.icon} />
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={styles.input}
      />
      {value && (
        <button type="button" className={styles.clear} onClick={() => onChange('')} aria-label="Clear search">
          <X size={14} />
        </button>
      )}
    </label>
  )
}

export default SearchInput
