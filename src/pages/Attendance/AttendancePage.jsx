import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, CalendarX2, Download, List, RefreshCw } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllAttendance, useAttendanceByDate } from '../../hooks/useAttendance.js'
import { useHolidays } from '../../hooks/useHolidays.js'
import { useLeaveRequests } from '../../hooks/useCollections.js'
import { useOrganizationTabs } from '../../hooks/useOrganizationTabs.js'
import { ATTENDED } from '../../constants/attendance.js'
import { employeesInMonth } from '../../utils/attendanceDay.js'
import {
  buildLeaveRequestIndex,
  holidayForDate,
  resolveAttendanceCell,
} from '../../utils/attendanceStatus.js'
import { toISODate } from '../../utils/date.js'
import { downloadCsv } from '../../utils/csv.js'
import { pullAllHikvisionData } from '../../services/hikvisionService.js'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import OrganizationTabs from '../../components/common/OrganizationTabs/OrganizationTabs.jsx'
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import { errorToast } from '../../utils/toast.js'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import AttendanceEditModal from '../../components/attendance/AttendanceEditModal/AttendanceEditModal.jsx'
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

function AttendancePage() {
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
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
  const [editing, setEditing] = useState(null) // { employee, date }
  const clearToast = useCallback(() => setToast(''), [])

  const { records, loading: recordsLoading, error: recordsError } = useAttendanceByDate(today)
  const { allRecords, loading: allLoading, error: allError } = useAllAttendance()
  const { holidayByDate, loading: holidaysLoading, error: holidaysError } = useHolidays()
  const { leaves, loading: leavesLoading, error: leavesError } = useLeaveRequests()
  // The calendar waits for everything, so nobody is counted as absent by mistake.
  const loading =
    employeesLoading ||
    recordsLoading ||
    leavesLoading ||
    holidaysLoading ||
    allLoading
  const loadError =
    employeesError ||
    recordsError ||
    holidaysError ||
    allError ||
    leavesError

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

  const todayHoliday = useMemo(() => holidayForDate(today, holidayByDate.get(today)), [today, holidayByDate])
  const counts = useMemo(() => {
    const result = {}
    eligible.forEach((emp) => {
      const key = `${emp.id}_${today}`
      const cell = resolveAttendanceCell(emp, today, {
        holiday: todayHoliday,
        record: records[emp.id] || null,
        leaveRequest: leaveByEmpDate.get(key) || null,
        today,
      })
      if (cell.summaryStatus) {
        result[cell.summaryStatus] = (result[cell.summaryStatus] || 0) + 1
      }
    })
    return result
  }, [eligible, records, leaveByEmpDate, todayHoliday, today])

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
            holiday: holidayByDate.get(d),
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

  const editedKey = editing ? `${editing.employee.id}_${editing.date}` : ''
  const editedRecord = recordByEmpDate.get(editedKey) || null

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
          disabled={loading || Boolean(loadError) || !monthVisible.length}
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
              disabled: loading || Boolean(loadError) || !monthVisible.length,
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

      {!loading && !loadError && (
        <AttendanceSummary counts={counts} total={eligible.length} holiday={todayHoliday} />
      )}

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
          holidayByDate={holidayByDate}
          leaveByEmpDate={leaveByEmpDate}
          month={month}
          dayLink={dayLink}
        />
      ) : monthVisible.length ? (
        <MonthlyAttendanceGrid
          key={`${month}|${orgFilter}|${department}|${query}`}
          employees={monthVisible}
          allRecords={allRecords}
          holidayByDate={holidayByDate}
          leaveByEmpDate={leaveByEmpDate}
          month={month}
          onCellClick={(employee, date) => setEditing({ employee, date })}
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

      {editing && (
        <AttendanceEditModal
          employee={editing.employee}
          date={editing.date}
          record={editedRecord}
          resolved={resolveAttendanceCell(editing.employee, editing.date, {
            holiday: holidayByDate.get(editing.date),
            record: editedRecord,
            leaveRequest: leaveByEmpDate.get(editedKey) || null,
            today,
          })}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null)
            setToast(message)
          }}
        />
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default AttendancePage
