import { useMemo } from 'react'
import { CalendarClock, ListTodo, Rocket, UserCheck, Users } from 'lucide-react'
import { useHolidays } from '../../../hooks/useHolidays.js'
import { holidayForDate } from '../../../utils/attendanceStatus.js'
import { ATTENDED } from '../../../constants/attendance.js'
import { ACTIVE_PROJECT_STATUSES } from '../../../constants/projects.js'
import { addDays, fromISODate, toISODate } from '../../../utils/date.js'
import StatCard from './StatCard.jsx'
import styles from './StatsOverview.module.css'

/** All numbers are computed live from Firestore data — nothing is hard-coded. */
function StatsOverview({ employees, projects, tasks, todayAttendance, loading }) {
  const { holidayByDate } = useHolidays()
  const stats = useMemo(() => {
    const today = toISODate()
    const weekAgo = fromISODate(addDays(today, -7)).getTime()
    const weekEnd = addDays(today, 6)

    const activeProjects = projects.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status))
    const newProjects = projects.filter((p) => (p.createdAt || 0) >= weekAgo).length

    const activeEmployees = employees.filter((e) => e.status !== 'Inactive')
    const joinedThisMonth = employees.filter((e) => e.joinDate?.startsWith(today.slice(0, 7))).length

    const expectedToday = activeEmployees.filter((e) => !e.joinDate || e.joinDate <= today)
    const presentToday = expectedToday.filter((e) => ATTENDED.includes(todayAttendance[e.id]?.status)).length

    const openTasks = tasks.filter((t) => !t.done)
    const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today).length
    const dueThisWeek = openTasks.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd)

    return [
      { id: 'projects', label: 'Active projects', value: activeProjects.length, delta: `+${newProjects}`, note: 'this week', icon: Rocket, to: '/projects' },
      { id: 'team', label: 'Team members', value: activeEmployees.length, delta: `+${joinedThisMonth}`, note: 'this month', icon: Users, to: '/employees' },
      { id: 'present', label: 'Present today', value: presentToday, note: holidayForDate(today, holidayByDate.get(today)) ? 'Company holiday' : `of ${expectedToday.length} expected`, icon: UserCheck, to: '/attendance' },
      { id: 'tasks', label: 'My open tasks', value: openTasks.length, note: `${tasks.length - openTasks.length} done`, icon: ListTodo },
      { id: 'due', label: 'Due this week', value: dueThisWeek.length, note: overdue ? `${overdue} overdue` : 'none overdue', icon: CalendarClock, warn: overdue > 0 },
    ]
  }, [employees, projects, tasks, todayAttendance, holidayByDate])

  return (
    <section className={styles.grid} aria-label="Key metrics" aria-busy={loading}>
      {stats.map((stat) => (
        <StatCard key={stat.id} {...stat} loading={loading} />
      ))}
    </section>
  )
}

export default StatsOverview
