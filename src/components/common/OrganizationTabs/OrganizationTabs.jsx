import styles from './OrganizationTabs.module.css'

/** Company filter tabs. Shows nothing when there is only "All". */
function OrganizationTabs({ tabs, value, onChange }) {
  if (tabs.length < 2) return null
  return (
    <div className={styles.tabs} role="tablist" aria-label="Filter by organization">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={`${styles.tab} ${value === tab.value ? styles.active : ''}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export default OrganizationTabs
