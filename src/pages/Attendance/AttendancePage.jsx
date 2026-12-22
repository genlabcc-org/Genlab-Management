import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarX2, Download, RefreshCw } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllAttendance, useAttendanceByDate } from '../../hooks/useAttendance.js'
import { useAllMovements, useLeaveRequests } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { ATTENDED, LATE_AFTER } from '../../constants/attendance.js'
import {
  buildLeaveRequestIndex,
  buildMovementIndex,
  isSundayISO,
  resolveAttendanceCell,
} from '../../utils/attendanceStatus.js'
import { formatDate, formatTime12h, toISODate } from '../../utils/date.js'
import { downloadCsv } from '../../utils/csv.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  canReachDevice,
  loadDeviceConfig,
  pullAllHikvisionData,
  saveDeviceConfig,
  syncBridgeAuthToken,
} from '../../services/hikvisionService.js'
import { auth } from '../../services/firebase.js'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { FormField, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import AttendanceToolbar from '../../components/attendance/AttendanceToolbar/AttendanceToolbar.jsx'
import AttendanceSummary from '../../components/attendance/AttendanceSummary/AttendanceSummary.jsx'
import MonthlyAttendanceGrid from '../../components/attendance/MonthlyAttendanceGrid/MonthlyAttendanceGrid.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import BiometricDeviceModal from '../../components/attendance/BiometricDeviceModal/BiometricDeviceModal.jsx'
import styles from './AttendancePage.module.css'

/** Employees expected at work on a given date. */
const eligibleOn = (employees, date) =>
  employees.filter((emp) => emp.status !== 'Inactive' && (!emp.joinDate || emp.joinDate <= date))

function rateFor(employees, dayRecords = {}) {
  if (!employees.length) return { rate: 0, attended: 0, total: 0 }
  const attended = employees.filter((emp) => ATTENDED.includes(dayRecords[emp.id]?.status)).length
  return { rate: Math.round((attended / employees.length) * 100), attended, total: employees.length }
}

function AttendancePage() {
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    updateEmployee,
    saveAttendance,
    clearAttendance,
    ingestDevicePunches,
    importAllDeviceData,
    lastLivePunch,
  } = useEmployees()
  const today = toISODate()
  const [month, setMonth] = useState(() => today.slice(0, 7))
  const [orgFilter, setOrgFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState('all')
  const [toast, setToast] = useState('')
  const [deviceOpen, setDeviceOpen] = useState(false)
  const [deviceConfig, setDeviceConfig] = useState(loadDeviceConfig)
  const [syncingDevice, setSyncingDevice] = useState(false)
  const autoImportedOnceRef = useRef(false)
  const [seenLivePunch, setSeenLivePunch] = useState(lastLivePunch)
  const [manualModal, setManualModal] = useState(null)
  const [manualError, setManualError] = useState('')
  const [savingManual, setSavingManual] = useState(false)
  const clearToast = useCallback(() => setToast(''), [])

  const { records, loading: recordsLoading, error: recordsError } = useAttendanceByDate(today)
  const { allRecords } = useAllAttendance()
  const { organizations } = useOrganizations()
  const { leaves, loading: leavesLoading } = useLeaveRequests()
  const { movements } = useAllMovements()
  const loading = employeesLoading || recordsLoading || leavesLoading
  const loadError = employeesError || recordsError

  const organizationById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const organizationTabs = useMemo(() => {
    const opts = [{ value: 'all', label: 'All' }]
    const seenNames = new Set()
    organizations.forEach((org) => {
      opts.push({ value: org.id, label: org.name })
      if (org.name) seenNames.add(String(org.name).trim().toLowerCase())
    })
    employees.forEach((emp) => {
      const name = String(emp.organization || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (seenNames.has(key)) return
      seenNames.add(key)
      opts.push({ value: `name:${key}`, label: name })
    })
    return opts
  }, [organizations, employees])

  const matchesOrg = useCallback(
    (emp, orgVal) => {
      if (orgVal === 'all') return true
      if (!emp) return false
      if (orgVal.startsWith('name:')) {
        return String(emp.organization || '').trim().toLowerCase() === orgVal.slice(5)
      }
      if (emp.organizationId && emp.organizationId === orgVal) return true
      const orgName = String(organizationById[orgVal]?.name || '').trim().toLowerCase()
      return Boolean(orgName && String(emp.organization || '').trim().toLowerCase() === orgName)
    },
    [organizationById],
  )

  const leaveByEmpDate = useMemo(() => buildLeaveRequestIndex(leaves), [leaves])
  const movementByEmpDate = useMemo(() => buildMovementIndex(movements), [movements])

  const recordByEmpDate = useMemo(() => {
    const map = new Map()
    allRecords.forEach((rec) => {
      if (rec.employeeId && rec.date) map.set(`${rec.employeeId}_${rec.date}`, rec)
    })
    return map
  }, [allRecords])

  if (lastLivePunch !== seenLivePunch) {
    setSeenLivePunch(lastLivePunch)
    if (lastLivePunch) {
      setToast(
        `Live ${lastLivePunch.verifyMode} scan: ${lastLivePunch.employeeName} (${lastLivePunch.employeeCode}) at ${formatTime12h(lastLivePunch.time)}.`,
      )
    }
  }

  const handleIngestPunches = useCallback(
    (punches) => ingestDevicePunches(punches),
    [ingestDevicePunches],
  )

  const handleFullDeviceImport = useCallback(
    async (cfg = deviceConfig) => {
      const dump = await pullAllHikvisionData(cfg)
      const summary = await importAllDeviceData({ users: dump.users, punches: dump.punches })
      const nextCfg = {
        ...cfg,
        deviceInfo: dump.deviceInfo || cfg.deviceInfo,
        lastSyncAt: new Date().toISOString(),
      }
      setDeviceConfig(nextCfg)
      saveDeviceConfig(nextCfg)
      return { dump, summary }
    },
    [deviceConfig, importAllDeviceData],
  )

  useEffect(() => {
    auth.currentUser
      ?.getIdToken()
      .then((token) => syncBridgeAuthToken(deviceConfig, token))
      .catch(() => { })
  }, [deviceConfig])

  // Auto-pull all existing users & attendance history once when the verified terminal config is present
  useEffect(() => {
    if (autoImportedOnceRef.current || employeesLoading || !canReachDevice(deviceConfig)) return
    autoImportedOnceRef.current = true
    handleFullDeviceImport(deviceConfig)
      .then(({ dump, summary }) => {
        if (dump.users.length || dump.punches.length) {
          setToast(
            `Synced device: ${dump.users.length} user${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) & ${summary.matchedPunches} punch${summary.matchedPunches === 1 ? '' : 'es'}.`,
          )
        }
      })
      .catch(() => { })
  }, [employeesLoading, deviceConfig, handleFullDeviceImport])

  const handleQuickDeviceSync = async () => {
    if (!canReachDevice(deviceConfig)) {
      setDeviceOpen(true)
      return
    }
    setSyncingDevice(true)
    try {
      const { dump, summary } = await handleFullDeviceImport(deviceConfig)
      if (!dump.historyComplete) {
        setToast(
          errorToast(
            `Saved ${summary.matchedPunches} scans, but the terminal did not return its full history. Try the sync again.`,
          ),
        )
      } else if (!dump.users.length && !dump.punches.length) {
        setToast('Connected to DS-K1T320EFWX, but no enrolled users or attendance events were found on the device.')
      } else {
        setToast(
          `Saved to DB: ${dump.users.length} device user${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) and ${summary.matchedPunches} punch${summary.matchedPunches === 1 ? '' : 'es'} across ${summary.updatedRecords} record${summary.updatedRecords === 1 ? '' : 's'}.`,
        )
      }
    } catch {
      setToast('Could not import from the terminal. Showing saved attendance.')
    }
    setSyncingDevice(false)
  }

  const eligible = useMemo(
    () => eligibleOn(employees, today).filter((emp) => matchesOrg(emp, orgFilter)),
    [employees, today, matchesOrg, orgFilter],
  )

  // Monthly grid: everyone who had joined by the end of the month
  // (ex-employees only when they have attendance that month).
  const monthVisible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const monthEnd = `${month}-31`
    const withRecords = new Set(
      allRecords.filter((r) => r.date?.startsWith(month)).map((r) => r.employeeId),
    )
    return employees.filter(
      (emp) =>
        (emp.status !== 'Inactive' || withRecords.has(emp.id)) &&
        (!emp.joinDate || emp.joinDate <= monthEnd) &&
        matchesOrg(emp, orgFilter) &&
        (department === 'all' || emp.department === department) &&
        (!q || [emp.name, emp.code, emp.role].some((v) => String(v || '').toLowerCase().includes(q))),
    )
  }, [employees, allRecords, month, matchesOrg, orgFilter, query, department])

  const counts = useMemo(() => {
    const result = {}
    const todayIsSunday = isSundayISO(today)
    eligible.forEach((emp) => {
      const key = `${emp.id}_${today}`
      const cell = resolveAttendanceCell(emp, today, {
        record: records[emp.id] || null,
        leaveRequest: leaveByEmpDate.get(key) || null,
        movement: movementByEmpDate.get(key) || null,
        today,
        isSunday: todayIsSunday,
      })
      if (cell.summaryStatus) {
        result[cell.summaryStatus] = (result[cell.summaryStatus] || 0) + 1
      }
    })
    return result
  }, [eligible, records, leaveByEmpDate, movementByEmpDate, today])

  const { rate } = rateFor(eligible, records)

  const openManualAttendance = (emp, targetDate, existingRec = null) => {
    if (!emp) return
    const rec = existingRec || recordByEmpDate.get(`${emp.id}_${targetDate}`) || null
    setManualError('')
    setManualModal({
      employeeId: emp.id,
      employeeName: emp.name,
      date: targetDate,
      checkIn: rec?.checkIn || '',
      checkOut: rec?.checkOut || '',
    })
  }

  const handleManualSubmit = async (e) => {
    e.preventDefault()
    if (!manualModal) return

    const { employeeId, employeeName, date: targetDate } = manualModal
    const checkIn = String(manualModal.checkIn || '').trim()
    const checkOut = String(manualModal.checkOut || '').trim()

    if (!checkIn) {
      setManualError('Please select a check-in time.')
      return
    }

    const status = checkIn > LATE_AFTER ? 'late' : 'present'
    const existing = recordByEmpDate.get(`${employeeId}_${targetDate}`)

    setSavingManual(true)
    setManualError('')
    try {
      await saveAttendance(targetDate, employeeId, {
        status,
        checkIn,
        checkOut,
        ...(checkOut !== (existing?.checkOut || '') ? { checkOutSource: 'manual' } : {}),
        source: 'manual',
      })
      setToast(
        `Saved ${employeeName} on ${formatDate(targetDate)} (${formatTime12h(checkIn)}${
          checkOut ? ` – ${formatTime12h(checkOut)}` : ''
        }).`,
      )
      setManualModal(null)
    } catch (err) {
      setManualError(dbErrorMessage(err))
    } finally {
      setSavingManual(false)
    }
  }

  const handleClearManual = async () => {
    if (!manualModal) return
    setSavingManual(true)
    setManualError('')
    try {
      await clearAttendance(manualModal.date, manualModal.employeeId)
      setToast(`Cleared attendance for ${manualModal.employeeName} on ${formatDate(manualModal.date)}.`)
      setManualModal(null)
    } catch (err) {
      setManualError(dbErrorMessage(err))
    } finally {
      setSavingManual(false)
    }
  }

  const exportMonthCsv = () => {
    const [y, m] = month.split('-').map(Number)
    const dayCount = new Date(y, m, 0).getDate()
    const dates = Array.from({ length: dayCount }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
    const byKey = new Map(
      allRecords.filter((r) => r.date?.startsWith(month)).map((r) => [`${r.employeeId}_${r.date}`, r]),
    )
    downloadCsv(
      `attendance-${month}.csv`,
      ['Employee ID', 'Name', 'Team', ...dates.map((d) => String(Number(d.slice(8)))), 'Days attended'],
      monthVisible.map((emp) => {
        const marks = dates.map((d) => {
          const key = `${emp.id}_${d}`
          return resolveAttendanceCell(emp, d, {
            record: byKey.get(key) || null,
            leaveRequest: leaveByEmpDate.get(key) || null,
            movement: movementByEmpDate.get(key) || null,
            today,
          }).label
        })
        const attended = dates.filter((d) => ATTENDED.includes(byKey.get(`${emp.id}_${d}`)?.status)).length
        return [emp.code, emp.name, emp.department, ...marks, attended]
      }),
    )
  }

  const hasExistingManual = Boolean(
    manualModal && recordByEmpDate.has(`${manualModal.employeeId}_${manualModal.date}`),
  )

  return (
    <div className={styles.page}>
      <TopbarActions>
        <Button
          variant="soft"
          icon={RefreshCw}
          onClick={handleQuickDeviceSync}
          disabled={syncingDevice || loading}
          className={styles.barBtn}
          title="Sync terminal"
          aria-label="Sync terminal"
        >
          <span className={styles.barBtnLabel}>{syncingDevice ? 'Syncing…' : 'Sync terminal'}</span>
        </Button>
        <Button
          variant="soft"
          icon={Download}
          onClick={exportMonthCsv}
          disabled={!monthVisible.length}
          className={styles.barBtn}
          title="Export CSV"
          aria-label="Export CSV"
        >
          <span className={styles.barBtnLabel}>Export CSV</span>
        </Button>
      </TopbarActions>

      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search employee"
          label="Search employee"
          width={180}
        />
      </TopbarActions>
      <TopbarActions slot="filters">
        <AttendanceToolbar
          embedded
          month={month}
          onMonthChange={setMonth}
          query={query}
          onQueryChange={setQuery}
          department={department}
          onDepartmentChange={setDepartment}
        />
      </TopbarActions>

      {organizationTabs.length > 1 && (
        <div className={styles.orgBar}>
          <div className={styles.orgTabs} role="tablist" aria-label="Filter by organization">
            {organizationTabs.map((org) => {
              const active = orgFilter === org.value
              return (
                <button
                  key={org.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setOrgFilter(org.value)}
                  className={`${styles.orgTab} ${active ? styles.orgTabActive : ''}`}
                >
                  {org.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <AttendanceSummary counts={counts} total={eligible.length} rate={rate} />

      {loading || loadError ? (
        <DataStatus loading={loading} error={loadError} rows={5} label="Loading attendance" />
      ) : monthVisible.length ? (
        <MonthlyAttendanceGrid
          key={`${month}|${orgFilter}|${department}|${query}`}
          employees={monthVisible}
          allRecords={allRecords}
          leaveByEmpDate={leaveByEmpDate}
          movementByEmpDate={movementByEmpDate}
          month={month}
          onCellClick={(emp, dayIso, rec) => openManualAttendance(emp, dayIso, rec)}
        />
      ) : (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={CalendarX2}
            title={employees.length ? 'No employees to show' : 'No employees yet'}
            description={
              employees.length
                ? 'Nobody matches this organization, team, or search for the selected month.'
                : 'Add employees first, then their attendance shows here.'
            }
          />
        </div>
      )}

      <BiometricDeviceModal
        open={deviceOpen}
        onClose={() => setDeviceOpen(false)}
        selectedDate={today}
        config={deviceConfig}
        onConfigChange={setDeviceConfig}
        employees={employees}
        onUpdateEmployee={updateEmployee}
        onIngestPunches={handleIngestPunches}
        onFullDeviceImport={handleFullDeviceImport}
        onNotify={setToast}
      />

      {manualModal && (
        <Modal
          open={Boolean(manualModal)}
          onClose={() => !savingManual && setManualModal(null)}
          title={manualModal.employeeName}
          subtitle={formatDate(manualModal.date)}
          width={380}
          footer={
            <div className={styles.manualFooter}>
              <div>
                {hasExistingManual && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleClearManual}
                    disabled={savingManual}
                  >
                    Clear
                  </Button>
                )}
              </div>
              <div className={styles.manualFooterActions}>
                <Button variant="soft" size="sm" onClick={() => setManualModal(null)} disabled={savingManual}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" form="manual-attendance-form" disabled={savingManual}>
                  {savingManual ? 'Saving…' : 'Save'}
                </Button>
              </div>
            </div>
          }
        >
          <form
            id="manual-attendance-form"
            onSubmit={handleManualSubmit}
            className={styles.timeForm}
          >
            <div className={styles.manualRow}>
              <FormField label="Check in" htmlFor="manual-checkin">
                <TextInput
                  id="manual-checkin"
                  type="time"
                  value={manualModal.checkIn}
                  onChange={(e) => {
                    setManualModal((prev) => ({ ...prev, checkIn: e.target.value }))
                    if (manualError) setManualError('')
                  }}
                  disabled={savingManual}
                />
              </FormField>

              <FormField label="Check out" htmlFor="manual-checkout">
                <TextInput
                  id="manual-checkout"
                  type="time"
                  value={manualModal.checkOut}
                  placeholder="Optional"
                  onChange={(e) =>
                    setManualModal((prev) => ({ ...prev, checkOut: e.target.value }))
                  }
                  disabled={savingManual}
                />
              </FormField>
            </div>

            {manualError && <p className={styles.manualError}>{manualError}</p>}
          </form>
        </Modal>
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default AttendancePage
