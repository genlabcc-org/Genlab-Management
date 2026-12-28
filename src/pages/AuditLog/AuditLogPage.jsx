import { useMemo, useState } from 'react'
import { Activity, ChevronRight, Download } from 'lucide-react'
import { useActivityLogs } from '../../hooks/useActivityLogs.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { downloadCsv } from '../../utils/csv.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import heading from '../../styles/headingFilter.module.css'
import phone from '../../styles/phoneList.module.css'
import styles from './AuditLogPage.module.css'

const MODULE_FILTERS = [
  'All',
  'Employees',
  'Attendance',
  'Projects',
  'Tasks',
  'Planner',
  'Users & Roles',
  'Organizations',
]

const MODULE_OPTIONS = MODULE_FILTERS.map((mod) => ({
  value: mod,
  label: mod === 'All' ? 'All modules' : mod,
}))

const PAGE_SIZE = 25

const TONE_DOTS = { danger: 'dotDanger', warning: 'dotWarning', success: 'dotSuccess' }
const dotClass = (log) => `${styles.dot} ${styles[TONE_DOTS[log.tone] || 'dotNeutral']}`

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

function formatFullTime(ms) {
  const ts = formatTimestamp(ms)
  return typeof ts === 'string' ? ts : `${ts.datePart}, ${ts.timePart}`
}

function AuditLogPage() {
  const { logs, loading, error } = useActivityLogs()
  const [moduleFilter, setModuleFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  // The open entry is in the address, so the phone's Back button returns to the list.
  const [openedId, setOpenedId] = useOpenedId('log')
  const opened = openedId ? logs.find((log) => log.id === openedId) || null : null

  const filterByModule = (mod) => {
    setModuleFilter(mod)
    setVisibleCount(PAGE_SIZE)
  }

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
      </TopbarActions>

      <TopbarActions>
        <Button
          variant="soft"
          icon={Download}
          onClick={handleExportCsv}
          disabled={!filtered.length}
          className={styles.barBtn}
        >
          Export CSV
        </Button>
        <OverflowMenu
          items={[
            {
              label: 'Export CSV',
              icon: Download,
              onClick: handleExportCsv,
              disabled: !filtered.length,
            },
          ]}
        />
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
                  onClick={() => filterByModule(mod)}
                  className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                >
                  {mod}
                </button>
              )
            })}
          </div>
          <span className={styles.countMeta}>
            Last 7 days · {filtered.length} {filtered.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        <div className={phone.head}>
          <span>Last 7 days ({filtered.length})</span>
          <SelectInput
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => filterByModule(e.target.value)}
            options={MODULE_OPTIONS}
            triggerLabel={moduleFilter === 'All' ? 'Module' : undefined}
            className={`${heading.filter} ${moduleFilter === 'All' ? '' : heading.neutral}`}
          />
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
              <table className={`${styles.table} ${phone.hideTable}`}>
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
                    return (
                      <tr key={log.id}>
                        <td>
                          <div className={styles.activityCell}>
                            <span className={dotClass(log)} aria-hidden="true" />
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

              {/* Phones: a simple list; tapping an entry opens it in full. */}
              <div className={phone.list}>
                {shown.map((log) => {
                  const ts = formatTimestamp(log.timestamp || log.createdAt)
                  return (
                    <button
                      key={log.id}
                      type="button"
                      className={phone.row}
                      onClick={() => setOpenedId(log.id)}
                    >
                      <Avatar
                        name={log.actorName || 'System'}
                        src={log.actorPhotoURL}
                        viewable={false}
                      />
                      <span className={phone.main}>
                        <span className={phone.name}>
                          <span className={`${dotClass(log)} ${styles.phoneDot}`} aria-hidden="true" />
                          {log.action}
                        </span>
                        {log.target && <span className={phone.sub}>{log.target}</span>}
                        <span className={phone.sub}>by {log.actorName || 'System'}</span>
                      </span>
                      <span className={styles.phoneTime}>
                        {typeof ts === 'string' ? (
                          ts
                        ) : (
                          <>
                            <span>{ts.timePart}</span>
                            <span className={phone.sub}>{ts.datePart}</span>
                          </>
                        )}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                    </button>
                  )
                })}
              </div>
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

      <Modal
        open={Boolean(opened)}
        onClose={() => setOpenedId('')}
        title="Activity details"
        width={420}
        mobilePage
      >
        {opened && (
          <div className={phone.body}>
            <div className={`${phone.card} ${phone.top}`}>
              <Avatar
                name={opened.actorName || 'System'}
                src={opened.actorPhotoURL}
                size="lg"
                viewable={false}
              />
              <div className={phone.main}>
                <span className={phone.title}>{opened.actorName || 'System'}</span>
                {opened.actorEmail && <span className={phone.sub}>{opened.actorEmail}</span>}
              </div>
            </div>
            <dl className={`${phone.card} ${phone.facts}`}>
              <div>
                <dt>Activity</dt>
                <dd>{opened.action}</dd>
              </div>
              {opened.target && (
                <div>
                  <dt>For</dt>
                  <dd>{opened.target}</dd>
                </div>
              )}
              <div>
                <dt>Module</dt>
                <dd>{opened.module || 'General'}</dd>
              </div>
              <div>
                <dt>Date &amp; time</dt>
                <dd>{formatFullTime(opened.timestamp || opened.createdAt)}</dd>
              </div>
            </dl>
            {opened.details && (
              <div className={`${phone.card} ${phone.note}`}>
                <span>Details</span>
                <p>{opened.details}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

export default AuditLogPage
