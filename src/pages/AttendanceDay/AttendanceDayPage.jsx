import { useMemo } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { CalendarX2 } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllAttendance } from '../../hooks/useAttendance.js'
import { useHolidays } from '../../hooks/useHolidays.js'
import { useLeaveRequests } from '../../hooks/useCollections.js'
import { useOrganizationTabs } from '../../hooks/useOrganizationTabs.js'
import { DAY_GROUPS, PRESENT_GROUP, employeesInMonth, groupDay } from '../../utils/attendanceDay.js'
import { buildLeaveRequestIndex } from '../../utils/attendanceStatus.js'
import { toISODate } from '../../utils/date.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import styles from './AttendanceDayPage.module.css'

/**
 * Who was absent, late, on leave and so on for one day, opened from the attendance calendar.
 * The address carries the calendar's company and team (?org=…&team=…), so the counts match.
 */
function AttendanceDayPage() {
  const { date } = useParams()
  const [searchParams] = useSearchParams()
  const org = searchParams.get('org') || 'all'
  const team = searchParams.get('team') || 'all'
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date)

  const { employees, loading: employeesLoading, error: employeesError } = useEmployees()
  const { allRecords, loading: recordsLoading, error: recordsError } = useAllAttendance()
  const { holidayByDate, loading: holidaysLoading, error: holidaysError } = useHolidays()
  const { leaves, loading: leavesLoading, error: leavesError } = useLeaveRequests()
  const { matchesOrg } = useOrganizationTabs(employees)
  const loading = employeesLoading || recordsLoading || leavesLoading || holidaysLoading
  const error = employeesError || recordsError || leavesError || holidaysError

  const people = useMemo(() => {
    const visible = employeesInMonth(employees, allRecords, date.slice(0, 7)).filter(
      (emp) => matchesOrg(emp, org) && (team === 'all' || emp.department === team),
    )
    return groupDay(visible, date, {
      recordByEmpDate: new Map(
        allRecords.filter((r) => r.date === date).map((r) => [`${r.employeeId}_${date}`, r]),
      ),
      holiday: holidayByDate.get(date),
      leaveByEmpDate: buildLeaveRequestIndex(leaves),
      today: toISODate(),
    })
  }, [employees, allRecords, leaves, holidayByDate, matchesOrg, org, team, date])

  if (!validDate) return <Navigate to="/attendance?view=calendar" replace />
  if (loading || error) {
    return <DataStatus loading={loading} error={error} rows={5} label="Loading attendance" />
  }

  const groups = [...DAY_GROUPS, PRESENT_GROUP].filter((g) => people[g.id])
  if (!groups.length) {
    return (
      <div className={styles.card}>
        <EmptyState
          icon={CalendarX2}
          title="Nothing recorded"
          description="Nobody was marked present, absent or on leave on this day."
        />
      </div>
    )
  }

  return (
    <div className={styles.groups}>
      {groups.map((g) => (
        <section key={g.id} className={styles.card} aria-label={g.label}>
          <h2 className={`${styles.head} ${styles[g.tone]}`}>
            {g.label} {people[g.id].length}
          </h2>
          {people[g.id].map(({ emp, note }) => (
            <div key={emp.id} className={styles.person}>
              <Avatar name={emp.name} src={emp.photoURL} size="sm" viewable={false} />
              <span className={styles.name}>{emp.name}</span>
              {note && <span className={styles.note}>{note}</span>}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

export default AttendanceDayPage
