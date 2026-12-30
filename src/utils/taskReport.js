import { fromISODate, timestampToISODate } from './date.js'
import { isTaskAssignedToEmployee } from './taskAssignees.js'

/** The totals of a task report, in the order they are shown. Every task is in exactly one. */
export const REPORT_GROUPS = [
  { id: 'done', label: 'Completed', tone: 'success' },
  { id: 'pending', label: 'Pending', tone: 'warning' },
  { id: 'overdue', label: 'Overdue', tone: 'danger' },
  { id: 'dropped', label: 'Dropped', tone: 'neutral' },
]

const LIST_ORDER = ['overdue', 'pending', 'done', 'dropped']

const daysBetween = (from, to) => Math.round((fromISODate(to) - fromISODate(from)) / 864e5)

/**
 * One employee's own tasks for their report. A task belongs to the month of its due date, or the
 * month it was created when it has none. `daysLate` is null when it can't be known.
 */
export function employeeTaskReport(tasks, employee, { employees = [], today }) {
  return tasks
    .filter((task) => task.kind !== 'event' && isTaskAssignedToEmployee(task, employee, employees))
    .map((task) => {
      const due = task.dueDate || task.date || ''
      const status = task.status === 'dropped' ? 'dropped' : task.done ? 'done' : task.status || 'todo'
      const closed = status === 'done' || status === 'dropped'
      const completedOn = status === 'done' ? timestampToISODate(task.completedAt) : ''
      return {
        id: task.id,
        task,
        status,
        group: closed ? status : due && due < today ? 'overdue' : 'pending',
        due,
        month: (due || timestampToISODate(task.createdAt)).slice(0, 7),
        completedOn,
        daysLate: due && completedOn ? Math.max(0, daysBetween(due, completedOn)) : null,
      }
    })
    .sort(
      (a, b) =>
        LIST_ORDER.indexOf(a.group) - LIST_ORDER.indexOf(b.group) ||
        // Still to do: nearest due date first, no date last. Finished: latest first.
        (a.group === 'overdue' || a.group === 'pending'
          ? (a.due || '9999').localeCompare(b.due || '9999')
          : (b.completedOn || b.due).localeCompare(a.completedOn || a.due)),
    )
}
