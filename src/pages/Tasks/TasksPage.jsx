import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  Check,
  CheckSquare,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useProjects } from '../../hooks/useCollections.js'
import { createTask, deleteTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import {
  FormField,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './TasksPage.module.css'

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'dropped', label: 'Dropped' },
]

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'dropped', label: 'Dropped' },
]

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const PRIORITY_OPTIONS = [
  { value: 'High', label: 'High' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Low', label: 'Low' },
]

const PRIORITY_FILTER = [{ value: 'all', label: 'All priorities' }, ...PRIORITY_OPTIONS]

const priorityTone = (priority) => {
  if (priority === 'High') return 'danger'
  if (priority === 'Medium') return 'warning'
  return 'neutral'
}

const resolveStatus = (task) => {
  if (task.status) return task.status
  return task.done ? 'done' : 'todo'
}

const emptyForm = () => ({
  title: '',
  projectId: '',
  assigneeId: '',
  status: 'todo',
  priority: 'Medium',
  dueDate: '',
  dueTime: '',
  notes: '',
})

function TasksPage() {
  const { employees } = useEmployees()
  const { projects } = useProjects()
  const { tasks, loading, error } = useAllTasks()
  const today = toISODate()

  const [statusFilter, setStatusFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )
  const projectById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  )

  const assigneeOptions = useMemo(
    () => [
      { value: '', label: 'Unassigned' },
      ...employees
        .filter((e) => e.status !== 'Inactive')
        .map((e) => ({
          value: e.id,
          label: e.name,
          sublabel: [e.code, e.department].filter(Boolean).join(' · '),
          avatar: e.photoURL || '',
          avatarName: e.name,
        })),
    ],
    [employees],
  )

  const projectOptions = useMemo(
    () => [
      { value: '', label: 'No project' },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects],
  )

  const projectFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All projects' },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tasks.filter((t) => {
      const st = resolveStatus(t)
      if (statusFilter !== 'all' && st !== statusFilter) return false
      if (projectFilter !== 'all' && t.projectId !== projectFilter) return false
      if (priorityFilter !== 'all' && (t.priority || 'Medium') !== priorityFilter) return false
      if (!q) return true
      const proj = t.projectId ? projectById[t.projectId] : null
      const emp = t.assigneeId ? employeeById[t.assigneeId] : null
      return [t.title, t.notes, proj?.name, t.projectName, emp?.name, t.assigneeName].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [tasks, statusFilter, projectFilter, priorityFilter, query, projectById, employeeById])

  const openCreate = () => {
    setEditingId('')
    setForm({
      ...emptyForm(),
      projectId: projectFilter !== 'all' ? projectFilter : '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (task) => {
    setEditingId(task.id)
    setForm({
      title: task.title || '',
      projectId: task.projectId || '',
      assigneeId: task.assigneeId || '',
      status: resolveStatus(task),
      priority: task.priority || 'Medium',
      dueDate: task.dueDate || '',
      dueTime: task.dueTime || '',
      notes: task.notes || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleToggleDone = async (task) => {
    const nextDone = !(task.done || resolveStatus(task) === 'done')
    try {
      await updateTask(task.id, {
        done: nextDone,
        status: nextDone ? 'done' : 'todo',
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleStatusChange = async (task, nextStatus) => {
    try {
      await updateTask(task.id, {
        status: nextStatus,
        done: nextStatus === 'done',
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanTitle = form.title.trim()
    if (!cleanTitle) {
      setFormError('Task title is required.')
      return
    }
    const project = form.projectId ? projectById[form.projectId] : null
    const assignee = form.assigneeId ? employeeById[form.assigneeId] : null
    const payload = {
      kind: 'task',
      title: cleanTitle,
      projectId: form.projectId || '',
      projectName: project?.name || '',
      assigneeId: form.assigneeId || '',
      assigneeName: assignee?.name || '',
      status: form.status,
      done: form.status === 'done',
      priority: form.priority,
      dueDate: form.dueDate || '',
      dueTime: form.dueTime || '',
      notes: form.notes.trim(),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateTask(editingId, payload)
        setToast(`Updated task "${cleanTitle}".`)
      } else {
        await createTask(payload)
        setToast(`Created task "${cleanTitle}".`)
      }
      setModalOpen(false)
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteTask(confirmDelete.id)
      setToast(`Deleted task "${confirmDelete.title}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search tasks, projects, or assignees…"
          label="Search tasks"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button icon={Plus} onClick={openCreate}>
          New task
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Filter tasks by status">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className={styles.filters}>
            <SelectInput
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              options={projectFilterOptions}
              className={styles.filterSelect}
            />
            <SelectInput
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              options={PRIORITY_FILTER}
              className={styles.filterSelect}
            />
          </div>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={5} label="Loading tasks" />
        ) : filtered.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={CheckSquare}
              title={tasks.length ? 'No matching tasks' : 'No tasks yet'}
              description={
                tasks.length
                  ? 'Try clearing the filters or search keyword.'
                  : 'Create a task to track work and due dates across your team.'
              }
              action={
                !tasks.length ? (
                  <Button icon={Plus} onClick={openCreate}>
                    New task
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Assignee</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Due date</th>
                  <th className={styles.actionsCol} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((task) => {
                  const status = resolveStatus(task)
                  const isDone = status === 'done'
                  const isClosed = isDone || status === 'dropped'
                  const project = task.projectId ? projectById[task.projectId] : null
                  const assignee = task.assigneeId ? employeeById[task.assigneeId] : null
                  const isOverdue = Boolean(task.dueDate && task.dueDate < today && !isClosed)

                  return (
                    <tr key={task.id} className={isClosed ? styles.rowDone : ''}>
                      <td>
                        <div className={styles.taskCell}>
                          <button
                            type="button"
                            className={`${styles.checkBtn} ${isDone ? styles.checkBtnDone : ''}`}
                            onClick={() => handleToggleDone(task)}
                            aria-label={isDone ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                          >
                            {isDone && <Check size={12} strokeWidth={3} />}
                          </button>
                          <div className={styles.taskText}>
                            <span className={styles.taskTitle}>{task.title}</span>
                            {task.notes && <span className={styles.taskNotes}>{task.notes}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        {project?.name || task.projectName ? (
                          <span className={styles.projectPill}>
                            <FolderKanban size={12} />
                            <span>{project?.name || task.projectName}</span>
                          </span>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td>
                        {assignee ? (
                          <div className={styles.assignee}>
                            <Avatar
                              name={assignee.name}
                              src={assignee.photoURL}
                              size="sm"
                              viewable={false}
                            />
                            <span className={styles.assigneeName}>{assignee.name}</span>
                          </div>
                        ) : (
                          <span className={styles.muted}>Unassigned</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={priorityTone(task.priority || 'Medium')}>
                          {task.priority || 'Medium'}
                        </Badge>
                      </td>
                      <td>
                        <SelectInput
                          aria-label={`Status for ${task.title}`}
                          value={status}
                          options={STATUS_OPTIONS}
                          onChange={(e) => handleStatusChange(task, e.target.value)}
                          className={`${styles.statusSelect} ${styles[statusClassKey(status)]}`}
                        />
                      </td>
                      <td>
                        {task.dueDate ? (
                          <span className={`${styles.dueDate} ${isOverdue ? styles.overdue : ''}`}>
                            <CalendarDays size={12} />
                            {formatDate(task.dueDate)}
                          </span>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td className={styles.actionsCol}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => openEdit(task)}
                            aria-label={`Edit ${task.title}`}
                            title="Edit task"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                            onClick={() => setConfirmDelete(task)}
                            aria-label={`Delete ${task.title}`}
                            title="Delete task"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingId ? 'Edit task' : 'New task'}
        width={460}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="task-form" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create task'}
            </Button>
          </>
        }
      >
        <form id="task-form" onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <FormField label="Task title" htmlFor="task-title" required>
            <TextInput
              id="task-title"
              name="title"
              placeholder="e.g. Finalize landing page copy"
              value={form.title}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Project" htmlFor="task-project">
              <SelectInput
                id="task-project"
                name="projectId"
                value={form.projectId}
                onChange={handleField}
                options={projectOptions}
                disabled={saving}
              />
            </FormField>

            <FormField label="Assignee" htmlFor="task-assignee">
              <SelectInput
                id="task-assignee"
                name="assigneeId"
                value={form.assigneeId}
                onChange={handleField}
                options={assigneeOptions}
                disabled={saving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Status" htmlFor="task-status">
              <SelectInput
                id="task-status"
                name="status"
                value={form.status}
                onChange={handleField}
                options={STATUS_OPTIONS}
                disabled={saving}
              />
            </FormField>

            <FormField label="Priority" htmlFor="task-priority">
              <SelectInput
                id="task-priority"
                name="priority"
                value={form.priority}
                onChange={handleField}
                options={PRIORITY_OPTIONS}
                disabled={saving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Due date" htmlFor="task-due">
              <TextInput
                id="task-due"
                name="dueDate"
                type="date"
                value={form.dueDate}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Time" htmlFor="task-time">
              <TextInput
                id="task-time"
                name="dueTime"
                type="time"
                placeholder="Optional"
                value={form.dueTime}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Notes" htmlFor="task-notes">
            <TextareaInput
              id="task-notes"
              name="notes"
              rows={3}
              placeholder="Details, checklist, or links…"
              value={form.notes}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          {formError && <p className={styles.formError}>{formError}</p>}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete task"
        message={`Delete "${confirmDelete?.title}"?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default TasksPage
