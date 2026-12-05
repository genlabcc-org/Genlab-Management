import { useMemo, useState } from 'react'
import { Activity, Download } from 'lucide-react'
import { useActivityLogs } from '../../hooks/useActivityLogs.js'
import { downloadCsv } from '../../utils/csv.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './AuditLogPage.module.css'

const MODULE_FILTERS = [
  'All',
  'Employees',
  'Attendance',
  'Users & Roles',
  'Organizations',
]

const PAGE_SIZE = 25

function formatTimestamp(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  const datePart = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  const timePart = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
  return { datePart, timePart }
}

function AuditLogPage() {
  const { logs, loading, error } = useActivityLogs()
  const [moduleFilter, setModuleFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return logs.filter((log) => {
      if (moduleFilter !== 'All' && log.module !== moduleFilter) return false
      if (!q) return true
      return [log.action, log.target, log.details, log.module, log.actorName, log.actorEmail].some(
        (v) =>
          String(v || '')
            .toLowerCase()
            .includes(q),
      )
    })
  }, [logs, moduleFilter, query])

  const shown = filtered.slice(0, visibleCount)
  const hasMore = filtered.length > visibleCount

  const handleExportCsv = () => {
    downloadCsv(
      `activity-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Time', 'Action', 'Target', 'Details', 'Module', 'Performed By', 'Email'],
      filtered.map((log) => {
        const ts = formatTimestamp(log.timestamp || log.createdAt)
        return [
          typeof ts === 'string' ? ts : ts.datePart,
          typeof ts === 'string' ? '' : ts.timePart,
          log.action || '',
          log.target || '',
          log.details || '',
          log.module || '',
          log.actorName || '',
          log.actorEmail || '',
        ]
      }),
    )
  }

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <div className={styles.topbarTitle}>
          <h1 className={styles.topbarHeading}>Activity Logs</h1>
          <p className={styles.topbarSub}>
            Track workspace actions across employees, attendance, roles, and organizations.
          </p>
        </div>
      </TopbarActions>

      <TopbarActions>
        <ExpandableSearch
          value={query}
          onChange={(val) => {
            setQuery(val)
            setVisibleCount(PAGE_SIZE)
          }}
          placeholder="Search activity, user, or module…"
          label="Search activity logs"
          width={240}
        />
        <Button
          variant="soft"
          icon={Download}
          onClick={handleExportCsv}
          disabled={!filtered.length}
        >
          Export CSV
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Filter logs by module">
            {MODULE_FILTERS.map((mod) => {
              const active = moduleFilter === mod
              return (
                <button
                  key={mod}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setModuleFilter(mod)
                    setVisibleCount(PAGE_SIZE)
                  }}
                  className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                >
                  {mod}
                </button>
              )
            })}
          </div>
          <span className={styles.countMeta}>
            {filtered.length} {filtered.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={5} label="Loading activity logs" />
        ) : shown.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={Activity}
              title={logs.length ? 'No matching activity' : 'No activity recorded yet'}
              description={
                logs.length
                  ? 'Try a different module filter or search keyword.'
                  : 'Actions like onboarding employees, updating attendance, changing roles, or creating organizations will appear here.'
              }
            />
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th>Module</th>
                    <th>Performed by</th>
                    <th className={styles.timeCol}>Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((log) => {
                    const ts = formatTimestamp(log.timestamp || log.createdAt)
                    const dotTone =
                      log.tone === 'danger'
                        ? styles.dotDanger
                        : log.tone === 'warning'
                          ? styles.dotWarning
                          : log.tone === 'success'
                            ? styles.dotSuccess
                            : styles.dotNeutral
                    return (
                      <tr key={log.id}>
                        <td>
                          <div className={styles.activityCell}>
                            <span className={`${styles.dot} ${dotTone}`} aria-hidden="true" />
                            <div className={styles.activityText}>
                              <p className={styles.activityMain}>
                                <span className={styles.action}>{log.action}</span>
                                {log.target && (
                                  <>
                                    <span className={styles.sep}>·</span>
                                    <span className={styles.target}>{log.target}</span>
                                  </>
                                )}
                              </p>
                              {log.details && <p className={styles.details}>{log.details}</p>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <Badge tone="neutral">{log.module || 'General'}</Badge>
                        </td>
                        <td>
                          <div className={styles.actor}>
                            <Avatar
                              name={log.actorName || 'System'}
                              src={log.actorPhotoURL}
                              size="sm"
                              viewable={false}
                            />
                            <div className={styles.actorText}>
                              <span className={styles.actorName}>{log.actorName || 'System'}</span>
                              {log.actorEmail && (
                                <span className={styles.actorEmail}>{log.actorEmail}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={styles.timeCol}>
                          {typeof ts === 'string' ? (
                            <span className={styles.timeSub}>{ts}</span>
                          ) : (
                            <div className={styles.timeStack}>
                              <span className={styles.timeDate}>{ts.datePart}</span>
                              <span className={styles.timeSub}>{ts.timePart}</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {hasMore && (
              <div className={styles.loadMore}>
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                >
                  Load more ({filtered.length - visibleCount} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

export default AuditLogPage
