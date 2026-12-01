import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  CalendarX2,
  CheckCheck,
  Download,
  History,
  RefreshCw,
  ScanFace,
} from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllAttendance, useAttendanceByDate } from '../../hooks/useAttendance.js'
import { firestoreMessage } from '../../utils/firestoreError.js'
import { ATTENDED, LATE_AFTER, statusMeta } from '../../constants/attendance.js'
import {
  currentTime,
  formatDate,
  formatDuration,
  formatTime12h,
  minutesBetween,
  toISODate,
} from '../../utils/date.js'
import { downloadCsv } from '../../utils/csv.js'
import {
  getEmployeePersonId,
  isBridgeAvailable,
  loadDeviceConfig,
  pullAllHikvisionData,
  saveDeviceConfig,
  syncBridgeAuthToken,
} from '../../services/hikvisionService.js'
import { auth } from '../../services/firebase.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { FormField, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import AttendanceToolbar from '../../components/attendance/AttendanceToolbar/AttendanceToolbar.jsx'
import AttendanceSummary from '../../components/attendance/AttendanceSummary/AttendanceSummary.jsx'
import AttendanceTable from '../../components/attendance/AttendanceTable/AttendanceTable.jsx'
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
    saveAttendanceBatch,
    ingestDevicePunches,
    importAllDeviceData,
    lastLivePunch,
  } = useEmployees()
  const [date, setDate] = useState(toISODate)
  const [viewMode, setViewMode] = useState('daily')
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState('all')
  const [toast, setToast] = useState('')
  const [deviceOpen, setDeviceOpen] = useState(false)
  const [deviceConfig, setDeviceConfig] = useState(loadDeviceConfig)
  const [syncingDevice, setSyncingDevice] = useState(false)
  const [autoImportedOnce, setAutoImportedOnce] = useState(false)
  const [seenLivePunch, setSeenLivePunch] = useState(lastLivePunch)
  // Follow live scans to their date until the user picks another day.
  const [followLive, setFollowLive] = useState(true)
  const [timePrompt, setTimePrompt] = useState(null)
  const [timeError, setTimeError] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const isToday = date === toISODate()
  const { records, loading: recordsLoading, error: recordsError } = useAttendanceByDate(date)
  const { allRecords, dateList } = useAllAttendance()
  const loading = employeesLoading || recordsLoading
  const loadError = employeesError || recordsError

  const selectDate = (nextDate) => {
    setDate(nextDate)
    setFollowLive(nextDate === toISODate())
  }

  // React once per new live scan (never on date changes, so browsing is not interrupted).
  if (lastLivePunch !== seenLivePunch) {
    setSeenLivePunch(lastLivePunch)
    if (lastLivePunch) {
      if (followLive) setDate(lastLivePunch.date)
      setToast(
        `Live ${lastLivePunch.verifyMode} scan: ${lastLivePunch.employeeName} (${lastLivePunch.employeeCode}) at ${formatTime12h(lastLivePunch.time)}.`,
      )
    }
  }

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )

  const filteredHistoryRecords = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allRecords.filter((rec) => {
      const emp = employeeById[rec.employeeId]
      if (!emp) return false
      if (department !== 'all' && emp.department !== department) return false
      if (!q) return true
      return [emp.name, emp.code, emp.role, rec.date].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [allRecords, employeeById, department, query])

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

      // If the device has attendance records and the currently viewed date is not in them, jump to the latest device date
      if (followLive && summary.dates?.length > 0 && !summary.dates.includes(date)) {
        setDate(summary.dates[0])
      }
      return { dump, summary }
    },
    [deviceConfig, importAllDeviceData, date, followLive],
  )

  useEffect(() => {
    auth.currentUser
      ?.getIdToken()
      .then((token) => syncBridgeAuthToken(deviceConfig, token))
      .catch(() => {})
  }, [deviceConfig])

  // Auto-pull all existing users & attendance history once when the verified terminal config is present
  useEffect(() => {
    if (autoImportedOnce || employeesLoading || !isBridgeAvailable(deviceConfig) || !deviceConfig.ip || !deviceConfig.password) return
    setAutoImportedOnce(true)
    handleFullDeviceImport(deviceConfig)
      .then(({ dump, summary }) => {
        if (dump.users.length || dump.punches.length) {
          setToast(
            `Synced device: ${dump.users.length} user${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) & ${summary.matchedPunches} punch${summary.matchedPunches === 1 ? '' : 'es'}.`,
          )
        }
      })
      .catch(() => {})
  }, [autoImportedOnce, employeesLoading, deviceConfig, handleFullDeviceImport])

  const handleQuickDeviceSync = async () => {
    if (!isBridgeAvailable(deviceConfig)) {
      setToast('Attendance updates by itself here. Importing from the terminal needs the office network.')
      return
    }
    if (!deviceConfig.password) {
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
      setToast(
        'Could not import from the terminal. Showing saved attendance.',
      )
    }
    setSyncingDevice(false)
  }

  /** Runs a Firestore write and shows an error toast if it fails. */
  const write = (promise, successMessage) =>
    promise
      .then(() => successMessage && setToast(successMessage))
      .catch((err) => setToast(errorToast(firestoreMessage(err))))

  const updateAttendance = (employeeId, patch) => write(saveAttendance(date, employeeId, patch))
  const eligible = useMemo(() => eligibleOn(employees, date), [employees, date])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return eligible.filter(
      (emp) =>
        (department === 'all' || emp.department === department) &&
        (!q || [emp.name, emp.code, emp.role].some((v) => v.toLowerCase().includes(q))),
    )
  }, [eligible, query, department])

  const counts = useMemo(() => {
    const result = {}
    eligible.forEach((emp) => {
      const status = records[emp.id]?.status
      if (status) result[status] = (result[status] || 0) + 1
    })
    return result
  }, [eligible, records])

  const { rate } = rateFor(eligible, records)

  /* ---------- marking ---------- */

  const handleStatusChange = (employeeId, status) => {
    if (!status) {
      write(clearAttendance(date, employeeId))
      return
    }
    if (status === 'absent' || status === 'leave') {
      updateAttendance(employeeId, { status, checkIn: '', checkOut: '', source: 'manual' })
      return
    }
    const emp = employees.find((e) => e.id === employeeId)
    const existing = records[employeeId] || {}
    setTimeError('')
    setTimePrompt({
      mode: 'single',
      employeeId,
      employeeName: emp?.name || 'Employee',
      status,
      checkIn: existing.checkIn || '',
      checkOut: existing.checkOut || '',
    })
  }

  const handleTimeChange = (employeeId, field, value) => {
    const patch = { [field]: value, source: 'manual' }
    if (field === 'checkOut') patch.checkOutSource = 'manual'
    const status = records[employeeId]?.status
    // Keep present/late in sync with the check-in time.
    if (field === 'checkIn' && value && (status === 'present' || status === 'late')) {
      patch.status = value > LATE_AFTER ? 'late' : 'present'
    }
    updateAttendance(employeeId, patch)
  }

  const handlePunch = (employeeId, field) => {
    const emp = employees.find((e) => e.id === employeeId)
    const existing = records[employeeId] || {}
    setTimeError('')
    setTimePrompt({
      mode: 'single',
      employeeId,
      employeeName: emp?.name || 'Employee',
      status: existing.status || 'present',
      checkIn: field === 'checkIn' ? currentTime() : existing.checkIn || '',
      checkOut: field === 'checkOut' ? currentTime() : existing.checkOut || '',
    })
  }

  const unmarkedVisible = visible.filter((emp) => !records[emp.id]?.status)

  const markAllPresent = () => {
    setTimeError('')
    setTimePrompt({
      mode: 'bulk',
      employeeName: `${unmarkedVisible.length} unmarked employee${unmarkedVisible.length === 1 ? '' : 's'}`,
      status: 'present',
      checkIn: '',
      checkOut: '',
    })
  }

  const handleTimePromptSubmit = (e) => {
    e.preventDefault()
    if (!timePrompt) return
    const checkIn = String(timePrompt.checkIn || '').trim()
    const checkOut = String(timePrompt.checkOut || '').trim()
    if (!checkIn) {
      setTimeError('Please enter a check-in time.')
      return
    }

    const resolvedStatus =
      timePrompt.status === 'half-day'
        ? 'half-day'
        : checkIn > LATE_AFTER
          ? 'late'
          : 'present'

    if (timePrompt.mode === 'bulk') {
      const onLeave = unmarkedVisible.filter((emp) => emp.status === 'On leave')
      const toPresent = unmarkedVisible.filter((emp) => emp.status !== 'On leave')
      const entries = [
        ...toPresent.map((emp) => ({
          employeeId: emp.id,
          patch: {
            status: resolvedStatus,
            checkIn,
            ...(checkOut ? { checkOut, checkOutSource: 'manual' } : {}),
            source: 'manual',
          },
        })),
        ...onLeave.map((emp) => ({
          employeeId: emp.id,
          patch: { status: 'leave', checkIn: '', checkOut: '', source: 'manual' },
        })),
      ]
      write(
        saveAttendanceBatch(date, entries),
        `Marked ${toPresent.length} ${statusMeta(resolvedStatus)?.label.toLowerCase()} at ${formatTime12h(checkIn)}` +
          (onLeave.length ? ` and ${onLeave.length} on leave.` : '.'),
      )
    } else {
      updateAttendance(timePrompt.employeeId, {
        status: resolvedStatus,
        checkIn,
        checkOut,
        ...(checkOut !== (records[timePrompt.employeeId]?.checkOut || '')
          ? { checkOutSource: 'manual' }
          : {}),
        source: 'manual',
      })
      setToast(
        `Updated ${timePrompt.employeeName} as ${statusMeta(resolvedStatus)?.label.toLowerCase()} (${formatTime12h(checkIn)}${
          checkOut ? ` – ${formatTime12h(checkOut)}` : ''
        }).`,
      )
    }
    setTimePrompt(null)
    setTimeError('')
  }

  const exportCsv = () => {
    downloadCsv(
      `attendance-${date}.csv`,
      ['Employee ID', 'Name', 'Department', 'Role', 'Status', 'Check in', 'Check out', 'Worked'],
      visible.map((emp) => {
        const r = records[emp.id] || {}
        return [
          emp.code,
          emp.name,
          emp.department,
          emp.role,
          statusMeta(r.status)?.label || 'Not marked',
          r.checkIn ? formatTime12h(r.checkIn) : '',
          r.checkOut ? formatTime12h(r.checkOut) : '',
          formatDuration(minutesBetween(r.checkIn, r.checkOut)),
        ]
      }),
    )
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Attendance"
        subtitle="Mark daily attendance, track check-ins and sync with Hikvision DS-K1T320EFWX."
        actions={
          <>
            <Button variant="surface" icon={ScanFace} onClick={() => setDeviceOpen(true)}>
              Biometric device
            </Button>
            <Button
              variant="surface"
              icon={RefreshCw}
              onClick={handleQuickDeviceSync}
              disabled={syncingDevice || loading}
            >
              {syncingDevice ? 'Syncing…' : 'Sync terminal'}
            </Button>
            <Button variant="surface" icon={Download} onClick={exportCsv} disabled={!visible.length}>
              Export CSV
            </Button>
            <Button icon={CheckCheck} onClick={markAllPresent} disabled={loading || !unmarkedVisible.length}>
              Mark all present
            </Button>
          </>
        }
      />

      <AttendanceToolbar
        date={date}
        onDateChange={(nextDate) => {
          selectDate(nextDate)
          setViewMode('daily')
        }}
        query={query}
        onQueryChange={setQuery}
        department={department}
        onDepartmentChange={setDepartment}
      />

      {dateList.length > 0 && (
        <section className={styles.datesBar} aria-label="Recorded attendance dates">
          <div className={styles.datesHeader}>
            <span className={styles.datesTitle}>
              <CalendarDays size={15} />
              Recorded attendance dates ({dateList.length})
            </span>
            <button
              type="button"
              className={`${styles.historyToggle} ${viewMode === 'history' ? styles.historyToggleActive : ''}`}
              onClick={() => setViewMode((prev) => (prev === 'history' ? 'daily' : 'history'))}
            >
              <History size={14} />
              <span>
                {viewMode === 'history'
                  ? 'Back to daily sheet'
                  : `View all dates history (${allRecords.length})`}
              </span>
            </button>
          </div>

          <div className={styles.dateChips}>
            {dateList.map((d) => {
              const active = viewMode === 'daily' && d.date === date
              return (
                <button
                  key={d.date}
                  type="button"
                  className={`${styles.dateChip} ${active ? styles.dateChipActive : ''}`}
                  onClick={() => {
                    selectDate(d.date)
                    setViewMode('daily')
                  }}
                >
                  <span className={styles.chipDate}>{formatDate(d.date)}</span>
                  <span className={styles.chipCount}>{d.attended} attended</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <AttendanceSummary counts={counts} total={eligible.length} rate={rate} />

      {loading || loadError ? (
        <DataStatus loading={loading} error={loadError} rows={5} label="Loading attendance" />
      ) : viewMode === 'history' ? (
        filteredHistoryRecords.length ? (
          <div className={styles.historyWrap}>
            <table className={styles.historyTable}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Check in</th>
                  <th>Check out</th>
                  <th>Worked</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistoryRecords.map((rec) => {
                  const emp = employeeById[rec.employeeId]
                  if (!emp) return null
                  const meta = statusMeta(rec.status)
                  const worked = minutesBetween(rec.checkIn, rec.checkOut)
                  return (
                    <tr key={`${rec.date}_${rec.employeeId}`}>
                      <td>
                        <button
                          type="button"
                          className={styles.dateJumpBtn}
                          onClick={() => {
                            selectDate(rec.date)
                            setViewMode('daily')
                          }}
                        >
                          <span className={styles.historyDateMain}>{formatDate(rec.date)}</span>
                          <span className={styles.historyDateSub}>
                            {formatDate(rec.date, { weekday: 'short' })}
                          </span>
                        </button>
                      </td>
                      <td>
                        <Link to={`/employees/${emp.id}`} className={styles.historyPerson}>
                          <Avatar name={emp.name} size="sm" />
                          <div>
                            <p className={styles.historyName}>{emp.name}</p>
                            <p className={styles.historySub}>
                              {emp.code} · #{getEmployeePersonId(emp)} · {emp.role}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className={styles.historyMuted}>{emp.department}</td>
                      <td className={styles.historyMono}>{formatTime12h(rec.checkIn)}</td>
                      <td className={styles.historyMono}>{formatTime12h(rec.checkOut)}</td>
                      <td className={styles.historyMono}>{formatDuration(worked)}</td>
                      <td>
                        {meta ? (
                          <Badge tone={meta.tone}>
                            {meta.label}
                            {rec.verifyMode ? ` · ${rec.verifyMode}` : ''}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.emptyWrap}>
            <EmptyState
              icon={CalendarX2}
              title="No matching attendance history"
              description="Try clearing the search or department filter above."
            />
          </div>
        )
      ) : visible.length ? (
        <AttendanceTable
          employees={visible}
          records={records}
          isToday={isToday}
          onStatusChange={handleStatusChange}
          onTimeChange={handleTimeChange}
          onPunch={handlePunch}
        />
      ) : (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={CalendarX2}
            title={employees.length ? 'No employees to show' : 'No employees yet'}
            description={
              employees.length
                ? 'Nobody matches this search or department for the selected day.'
                : 'Add employees first, then mark their attendance here.'
            }
          />
        </div>
      )}

      <p className={styles.legend}>
        <strong>P</strong> Present · <strong>L</strong> Late (after {formatTime12h(LATE_AFTER)}) · <strong>H</strong> Half
        day · <strong>LV</strong> On leave · <strong>A</strong> Absent — click a selected status again to clear it.
      </p>

      <BiometricDeviceModal
        open={deviceOpen}
        onClose={() => setDeviceOpen(false)}
        selectedDate={date}
        config={deviceConfig}
        onConfigChange={setDeviceConfig}
        employees={employees}
        onUpdateEmployee={updateEmployee}
        onIngestPunches={handleIngestPunches}
        onFullDeviceImport={handleFullDeviceImport}
        onNotify={setToast}
      />

      {timePrompt && (
        <Modal
          open={Boolean(timePrompt)}
          onClose={() => setTimePrompt(null)}
          title={`Enter time for ${timePrompt.employeeName}`}
          subtitle={`${formatDate(date)} · Status: ${statusMeta(timePrompt.status)?.label || 'Present'}`}
          width={420}
          footer={
            <>
              <Button variant="soft" onClick={() => setTimePrompt(null)}>
                Cancel
              </Button>
              <Button
                variant="soft"
                onClick={() =>
                  setTimePrompt((prev) => ({ ...prev, checkIn: currentTime() }))
                }
              >
                Use current time
              </Button>
              <Button type="submit" form="manual-attendance-time-form">
                Update attendance
              </Button>
            </>
          }
        >
          <form
            id="manual-attendance-time-form"
            onSubmit={handleTimePromptSubmit}
            className={styles.timeForm}
          >
            <FormField
              label="Check-in time"
              htmlFor="manual-checkin"
              error={timeError}
              required
            >
              <TextInput
                id="manual-checkin"
                type="time"
                value={timePrompt.checkIn}
                onChange={(e) => {
                  setTimePrompt((prev) => ({ ...prev, checkIn: e.target.value }))
                  if (timeError) setTimeError('')
                }}
                invalid={Boolean(timeError)}
                autoFocus
              />
            </FormField>

            <FormField
              label="Check-out time (optional)"
              htmlFor="manual-checkout"
              hint="Leave empty if still checked in"
            >
              <TextInput
                id="manual-checkout"
                type="time"
                value={timePrompt.checkOut}
                onChange={(e) =>
                  setTimePrompt((prev) => ({ ...prev, checkOut: e.target.value }))
                }
              />
            </FormField>
          </form>
        </Modal>
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default AttendancePage
