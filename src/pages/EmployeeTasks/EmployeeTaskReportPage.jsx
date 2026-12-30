import { useMemo, useState } from 'react'
import { CheckSquare, ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useProjects } from '../../hooks/useCollections.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { formatDate, toISODate } from '../../utils/date.js'
import { resolveTaskAssignees } from '../../utils/taskAssignees.js'
import { REPORT_GROUPS, employeeTaskReport } from '../../utils/taskReport.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import TaskDetailModal from '../../components/common/TaskDetailModal/TaskDetailModal.jsx'
import styles from './EmployeeTaskReportPage.module.css'

const TOTALS = [{ id: 'all', label: 'Total', tone: 'ink' }, ...REPORT_GROUPS]

const STATUS_BADGE = {
  todo: { label: 'To do', tone: 'info' },
  'in-progress': { label: 'In progress', tone: 'warning' },
  'on-hold': { label: 'On hold', tone: 'purple' },
  done: { label: 'Completed', tone: 'success' },
  dropped: { label: 'Dropped', tone: 'neutral' },
}

const monthLabel = (month) => formatDate(`${month}-01`, { month: 'long', year: 'numeric' })

function dateText({ status, group, due, completedOn, daysLate }) {
  if (status === 'done' && completedOn) {
    const done = formatDate(completedOn)
    if (daysLate === null) return done
    return daysLate
      ? `${done} · ${daysLate} ${daysLate === 1 ? 'day' : 'days'} late`
      : `${done} · On time`
  }
  if (!due) return 'No due date'
  return `${group === 'overdue' ? 'Overdue' : 'Due'} ${formatDate(due)}`
}

/** The signed-in employee's report of their own tasks: totals, on time or late, and the list. */
function EmployeeTaskReportPage() {
  const { user } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError } = useEmployees()
  const { items, loading: tasksLoading, error: tasksError } = useAllTasks()
  const { projects } = useProjects()
  const [month, setMonth] = useState('all')
  const [group, setGroup] = useState('all')
  const [openedId, setOpenedId] = useOpenedId('task')
  const today = toISODate()
  const loading = employeesLoading || tasksLoading
  const error = employeesError || tasksError

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    return email
      ? employees.find((e) => String(e.email || '').trim().toLowerCase() === email) || null
      : null
  }, [employees, user?.email])

  const report = useMemo(
    () => employeeTaskReport(items, me, { employees, today }),
    [items, me, employees, today],
  )

  if (loading || error) {
    return <DataStatus loading={loading} error={error} rows={5} label="Loading report" />
  }
  if (!report.length) {
    return (
      <section className={styles.card}>
        <EmptyState
          icon={CheckSquare}
          title="No tasks yet"
          description="Your report appears here once a task is assigned to you."
        />
      </section>
    )
  }

  const months = [...new Set(report.map((r) => r.month).filter(Boolean))].sort().reverse()
  const inMonth = month === 'all' ? report : report.filter((r) => r.month === month)
  const count = (id) => (id === 'all' ? inMonth : inMonth.filter((r) => r.group === id)).length
  const rows = group === 'all' ? inMonth : inMonth.filter((r) => r.group === group)
  const onTime = inMonth.filter((r) => r.daysLate === 0).length
  const late = inMonth.filter((r) => r.daysLate > 0).length

  const projectName = (task) =>
    projects.find((p) => p.id === task.projectId)?.name || task.projectName || ''
  const opened = report.find((r) => r.id === openedId)?.task || null
  const openedPeople = opened ? resolveTaskAssignees(opened, employees) : null

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <SelectInput
          aria-label="Month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          options={[
            { value: 'all', label: 'All months' },
            ...months.map((m) => ({ value: m, label: monthLabel(m) })),
          ]}
          className={styles.month}
        />
        {onTime + late > 0 && (
          <p className={styles.timing}>
            On time <strong>{onTime}</strong> · Late <strong>{late}</strong>
          </p>
        )}
      </div>

      <div className={styles.totals} role="group" aria-label="Show tasks">
        {TOTALS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`${styles.total} ${group === t.id ? styles.totalActive : ''}`}
            aria-pressed={group === t.id}
            onClick={() => setGroup(t.id)}
          >
            <span className={styles.totalLabel}>{t.label}</span>
            <span className={`${styles.totalValue} ${styles[t.tone]}`}>{count(t.id)}</span>
          </button>
        ))}
      </div>

      <section className={styles.card} aria-label="Tasks">
        {rows.length === 0 ? (
          <EmptyState icon={CheckSquare} title="No tasks here" description="Choose another total or month." />
        ) : (
          rows.map((r) => {
            const badge = STATUS_BADGE[r.status] || STATUS_BADGE.todo
            const project = projectName(r.task)
            return (
              <button key={r.id} type="button" className={styles.row} onClick={() => setOpenedId(r.id)}>
                <span className={styles.main}>
                  <span className={styles.title}>{r.task.title || 'Untitled'}</span>
                  {project && <span className={styles.project}>{project}</span>}
                  <span
                    className={`${styles.date} ${r.group === 'overdue' || r.daysLate > 0 ? styles.danger : ''}`}
                  >
                    {dateText(r)}
                  </span>
                </span>
                <span className={styles.status}>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </span>
                <ChevronRight size={16} aria-hidden="true" className={styles.chevron} />
              </button>
            )
          })
        )}
      </section>

      <TaskDetailModal
        open={Boolean(opened)}
        onClose={() => setOpenedId('')}
        task={opened}
        projectName={opened ? projectName(opened) : ''}
        assignees={openedPeople?.members}
        assigneeNames={openedPeople?.names}
        currentEmployeeId={me?.id || ''}
        today={today}
      />
    </div>
  )
}

export default EmployeeTaskReportPage
