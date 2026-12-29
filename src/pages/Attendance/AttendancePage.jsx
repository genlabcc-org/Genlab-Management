import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, CalendarX2, Download, List, RefreshCw } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllAttendance, useAttendanceByDate } from '../../hooks/useAttendance.js'
import { useLeaveRequests } from '../../hooks/useCollections.js'
import { useOrganizationTabs } from '../../hooks/useOrganizationTabs.js'
import { ATTENDED } from '../../constants/attendance.js'
import { employeesInMonth } from '../../utils/attendanceDay.js'
import {
  buildLeaveRequestIndex,
  isSundayISO,
  resolveAttendanceCell,
} from '../../utils/attendanceStatus.js'
import { currentTime, formatDate, formatTime12h, toISODate } from '../../utils/date.js'
import { manualAttendance, manualTimes } from '../../utils/manualAttendance.js'
import { downloadCsv } from '../../utils/csv.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { pullAllHikvisionData } from '../../services/hikvisionService.js'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import OrganizationTabs from '../../components/common/OrganizationTabs/OrganizationTabs.jsx'
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import { FormField, TextInput } from '../../components/common/FormField/FormField.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import AttendanceDayCounts from '../../components/attendance/AttendanceDayCounts/AttendanceDayCounts.jsx'
import AttendanceToolbar from '../../components/attendance/AttendanceToolbar/AttendanceToolbar.jsx'
import AttendanceSummary from '../../components/attendance/AttendanceSummary/AttendanceSummary.jsx'
import MonthlyAttendanceGrid from '../../components/attendance/MonthlyAttendanceGrid/MonthlyAttendanceGrid.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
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
    saveAttendance,
    clearAttendance,
    importAllDeviceData,
  } = useEmployees()
  const today = toISODate()
  // Kept in the address, so coming back from a day's page (or a refresh) shows the same thing.
  const [searchParams, setSearchParams] = useSearchParams()
  const setParam = (name, value, usual) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === usual) next.delete(name)
        else next.set(name, value)
        return next
      },
      { replace: true },
    )
  const thisMonth = today.slice(0, 7)
  const monthParam = searchParams.get('month') || ''
  const month = /^\d{4}-\d{2}$/.test(monthParam) && monthParam < thisMonth ? monthParam : thisMonth
  const calendarView = searchParams.get('view') === 'calendar'
  const orgFilter = searchParams.get('org') || 'all'
  const department = searchParams.get('team') || 'all'
  const setMonth = (value) => setParam('month', value, thisMonth)
  const setOrgFilter = (value) => setParam('org', value, 'all')
  const setDepartment = (value) => setParam('team', value, 'all')
  const setView = (value) => setParam('view', value, 'table')
  const dayLink = (iso) => {
    const filters = new URLSearchParams()
    if (orgFilter !== 'all') filters.set('org', orgFilter)
    if (department !== 'all') filters.set('team', department)
    return { pathname: `/attendance/${iso}`, search: filters.toString() }
  }
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState('')
  const [syncingDevice, setSyncingDevice] = useState(false)
  const [manualModal, setManualModal] = useState(null)
  const [manualError, setManualError] = useState('')
  const [savingManual, setSavingManual] = useState(false)
  const clearToast = useCallback(() => setToast(''), [])

  const { records, loading: recordsLoading, error: recordsError } = useAttendanceByDate(today)
  const { allRecords, loading: allLoading, error: allError } = useAllAttendance()
  const { leaves, loading: leavesLoading, error: leavesError } = useLeaveRequests()
  // The calendar waits for everything, so nobody is counted as absent by mistake.
  const loading =
    employeesLoading ||
    recordsLoading ||
    leavesLoading ||
    (calendarView && allLoading)
  const loadError =
    employeesError ||
    recordsError ||
    (calendarView && (allError || leavesError))

  const { organizationTabs, matchesOrg } = useOrganizationTabs(employees)

  const leaveByEmpDate = useMemo(() => buildLeaveRequestIndex(leaves), [leaves])

  const recordByEmpDate = useMemo(() => {
    const map = new Map()
    allRecords.forEach((rec) => {
      if (rec.employeeId && rec.date) map.set(`${rec.employeeId}_${rec.date}`, rec)
    })
    return map
  }, [allRecords])

  const handleFullDeviceImport = useCallback(async () => {
    const dump = await pullAllHikvisionData()
    const summary = await importAllDeviceData({ users: dump.users, punches: dump.punches })
    return { dump, summary }
  }, [importAllDeviceData])

  const handleQuickDeviceSync = async () => {
    setSyncingDevice(true)
    try {
      const { dump, summary } = await handleFullDeviceImport()
      if (!dump.historyComplete) {
        setToast(
          errorToast(
            `Saved ${summary.matchedPunches} scans, but the terminal did not return its full history. Try again in a few minutes.`,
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

  // Table and calendar: everyone who had joined by the end of the month
  // (ex-employees only when they have attendance that month). Search is for the table only.
  const monthVisible = useMemo(() => {
    const q = calendarView ? '' : query.trim().toLowerCase()
    return employeesInMonth(employees, allRecords, month).filter(
      (emp) =>
        matchesOrg(emp, orgFilter) &&
        (department === 'all' || emp.department === department) &&
        (!q || [emp.name, emp.code, emp.role].some((v) => String(v || '').toLowerCase().includes(q))),
    )
  }, [employees, allRecords, month, matchesOrg, orgFilter, calendarView, query, department])

  const counts = useMemo(() => {
    const result = {}
    const todayIsSunday = isSundayISO(today)
    eligible.forEach((emp) => {
      const key = `${emp.id}_${today}`
      const cell = resolveAttendanceCell(emp, today, {
        record: records[emp.id] || null,
        leaveRequest: leaveByEmpDate.get(key) || null,
        today,
        isSunday: todayIsSunday,
      })
      if (cell.summaryStatus) {
        result[cell.summaryStatus] = (result[cell.summaryStatus] || 0) + 1
      }
    })
    return result
  }, [eligible, records, leaveByEmpDate, today])

  const { rate } = rateFor(eligible, records)

  const openManualAttendance = (emp, targetDate, existingRec = null) => {
    if (!emp) return
    const rec = existingRec || recordByEmpDate.get(`${emp.id}_${targetDate}`) || null
    setManualError('')
    setManualModal({
      employeeId: emp.id,
      employeeName: emp.name,
      shiftTiming: emp.shiftTiming || '',
      date: targetDate,
      ...manualTimes(rec, emp.shiftTiming),
    })
  }

  const handleManualSubmit = async (e) => {
    e.preventDefault()
    if (!manualModal) return

    const { employeeId, employeeName, shiftTiming, date: targetDate } = manualModal
    const checkIn = String(manualModal.checkIn || '').trim()
    const checkOut = String(manualModal.checkOut || '').trim()
    const { error, patch } = manualAttendance({
      date: targetDate,
      checkIn,
      checkOut,
      record: recordByEmpDate.get(`${employeeId}_${targetDate}`),
      shiftTiming: shiftTiming,
      today,
      now: currentTime(),
    })
    if (error) {
      setManualError(error)
      return
    }

    setSavingManual(true)
    setManualError('')
    try {
      await saveAttendance(targetDate, employeeId, patch)
      setToast(
        `Saved ${employeeName} on ${formatDate(targetDate)} (${formatTime12h(checkIn)} – ${formatTime12h(checkOut)}).`,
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
          title="Load up to 90 days of scans and any new people from the device"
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
        <OverflowMenu
          items={[
            {
              label: syncingDevice ? 'Syncing…' : 'Sync terminal',
              icon: RefreshCw,
              onClick: handleQuickDeviceSync,
              disabled: syncingDevice || loading,
            },
            {
              label: 'Export CSV',
              icon: Download,
              onClick: exportMonthCsv,
              disabled: !monthVisible.length,
            },
          ]}
        />
      </TopbarActions>

      {!calendarView && (
        <TopbarActions slot="search">
          <ExpandableSearch
            value={query}
            onChange={setQuery}
            placeholder="Search employee"
            label="Search employee"
            width={180}
          />
        </TopbarActions>
      )}

      <div className={styles.tabsRow}>
        <OrganizationTabs tabs={organizationTabs} value={orgFilter} onChange={setOrgFilter} />
        <div className={styles.viewToggle}>
          <IconButton
            icon={List}
            label="Table view"
            aria-pressed={!calendarView}
            variant={calendarView ? 'surface' : 'primary'}
            onClick={() => setView('table')}
          />
          <IconButton
            icon={CalendarDays}
            label="Calendar view"
            aria-pressed={calendarView}
            variant={calendarView ? 'primary' : 'surface'}
            onClick={() => setView('calendar')}
          />
        </div>
      </div>

      <AttendanceSummary counts={counts} total={eligible.length} rate={rate} />

      <AttendanceToolbar
        month={month}
        onMonthChange={setMonth}
        department={department}
        onDepartmentChange={setDepartment}
      />

      {loading || loadError ? (
        <DataStatus loading={loading} error={loadError} rows={5} label="Loading attendance" />
      ) : monthVisible.length && calendarView ? (
        <AttendanceDayCounts
          employees={monthVisible}
          recordByEmpDate={recordByEmpDate}
          leaveByEmpDate={leaveByEmpDate}
          month={month}
          dayLink={dayLink}
        />
      ) : monthVisible.length ? (
        <MonthlyAttendanceGrid
          key={`${month}|${orgFilter}|${department}|${query}`}
          employees={monthVisible}
          allRecords={allRecords}
          leaveByEmpDate={leaveByEmpDate}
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

      {manualModal && (
        <Modal
          open={Boolean(manualModal)}
          onClose={() => !savingManual && setManualModal(null)}
          title={manualModal.employeeName}
          subtitle={[formatDate(manualModal.date), manualModal.shiftTiming].filter(Boolean).join(' · ')}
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
              <FormField label="Check in" htmlFor="manual-checkin" required>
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

              <FormField label="Check out" htmlFor="manual-checkout" required>
                <TextInput
                  id="manual-checkout"
                  type="time"
                  value={manualModal.checkOut}
                  onChange={(e) => {
                    setManualModal((prev) => ({ ...prev, checkOut: e.target.value }))
                    if (manualError) setManualError('')
                  }}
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
