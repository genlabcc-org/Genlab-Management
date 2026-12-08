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
import { useOrganizations } from '../../hooks/useOrganizations.js'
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

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'on-hold', label: 'On hold' },
  { value: 'done', label: 'Done' },
  { value: 'dropped', label: 'Dropped' },
]

const STATUS_FILTER = [{ value: 'all', label: 'All statuses' }, ...STATUS_OPTIONS]

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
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
  dropNote: '',
})

function TasksPage() {
  const { employees } = useEmployees()
  const { organizations } = useOrganizations()
  const { projects } = useProjects()
  const { tasks, loading, error } = useAllTasks()
  const today = toISODate()

  const [statusFilter, setStatusFilter] = useState('all')
  const [orgFilter, setOrgFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dropPrompt, setDropPrompt] = useState(null) // { task, note, error, saving }
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )
  const employeeByName = useMemo(() => {
    const map = {}
    employees.forEach((e) => {
      const key = String(e.name || '').trim().toLowerCase()
      if (key) map[key] = e
    })
    return map
  }, [employees])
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

  const organizationById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const organizationFilterOptions = useMemo(() => {
    const opts = [{ value: 'all', label: 'All organizations' }]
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

  const handleOrgFilterChange = (nextOrg) => {
    setOrgFilter(nextOrg)
    if (assigneeFilter !== 'all' && assigneeFilter !== '__unassigned__') {
      const currentEmp = employeeById[assigneeFilter]
      if (!matchesOrg(currentEmp, nextOrg)) {
        setAssigneeFilter('all')
      }
    }
  }

  const assigneeFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All employees' },
      { value: '__unassigned__', label: 'Unassigned' },
      ...employees
        .filter((e) => e.status !== 'Inactive' && matchesOrg(e, orgFilter))
        .map((e) => ({
          value: e.id,
          label: e.name,
          sublabel: [e.department, e.organization].filter(Boolean).join(' · '),
          avatar: e.photoURL || '',
          avatarName: e.name,
        })),
    ],
    [employees, matchesOrg, orgFilter],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tasks.filter((t) => {
      const st = resolveStatus(t)
      if (statusFilter !== 'all' && st !== statusFilter) return false
      if (projectFilter !== 'all' && t.projectId !== projectFilter) return false
      const nameKey = String(t.assigneeName || '').trim().toLowerCase()
      const emp = (t.assigneeId && employeeById[t.assigneeId]) || (nameKey && employeeByName[nameKey]) || null
      if (orgFilter !== 'all' && !matchesOrg(emp, orgFilter)) return false
      const resolvedEmpId = emp?.id || t.assigneeId || ''
      if (assigneeFilter === '__unassigned__') {
        if (resolvedEmpId || nameKey) return false
      } else if (assigneeFilter !== 'all' && resolvedEmpId !== assigneeFilter) {
        return false
      }
      if (priorityFilter !== 'all' && (t.priority || 'Medium') !== priorityFilter) return false
      if (!q) return true
      const proj = t.projectId ? projectById[t.projectId] : null
      return [
        t.title,
        t.notes,
        proj?.name,
        t.projectName,
        emp?.name,
        emp?.organization,
        t.assigneeName,
        t.createdByName,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [
    tasks,
    statusFilter,
    orgFilter,
    projectFilter,
    assigneeFilter,
    priorityFilter,
    query,
    projectById,
    employeeById,
    employeeByName,
    matchesOrg,
  ])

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
      dropNote: task.dropNote || '',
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
    if (resolveStatus(task) === 'dropped') return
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
    if (nextStatus === 'dropped') {
      setDropPrompt({ task, note: task.dropNote || '', error: '', saving: false })
      return
    }
    try {
      await updateTask(task.id, {
        status: nextStatus,
        done: nextStatus === 'done',
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleConfirmDrop = async (e) => {
    e.preventDefault()
    if (!dropPrompt) return
    const cleanNote = dropPrompt.note.trim()
    if (!cleanNote) {
      setDropPrompt((prev) =>
        prev ? { ...prev, error: 'Please add a reason for dropping this task.' } : null,
      )
      return
    }
    setDropPrompt((prev) => (prev ? { ...prev, saving: true, error: '' } : null))
    try {
      await updateTask(dropPrompt.task.id, {
        status: 'dropped',
        done: false,
        dropNote: cleanNote,
      })
      setToast(`Marked "${dropPrompt.task.title}" as Dropped.`)
      setDropPrompt(null)
    } catch (err) {
      setDropPrompt((prev) => (prev ? { ...prev, saving: false, error: dbErrorMessage(err) } : null))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanTitle = form.title.trim()
    if (!cleanTitle) {
      setFormError('Task title is required.')
      return
    }
    const cleanDropNote = form.dropNote.trim()
    if (form.status === 'dropped' && !cleanDropNote) {
      setFormError('Please add a reason for dropping this task.')
      return
    }
    const project = form.projectId ? projectById[form.projectId] : null
    const assignee = form.assigneeId ? employeeById[form.assigneeId] : null
    const existingTask = editingId ? tasks.find((t) => t.id === editingId) : null
    const assigneeChanged = Boolean(form.assigneeId && form.assigneeId !== existingTask?.assigneeId)
    const payload = {
      kind: 'task',
      title: cleanTitle,
      projectId: form.projectId || '',
      projectName: project?.name || '',
      assigneeId: form.assigneeId || '',
      assigneeName: assignee?.name || '',
      ...(assigneeChanged
        ? { assignedByRole: 'admin', assignedAt: Date.now(), seenByAssigneeAt: null }
        : {}),
      status: form.status,
      done: form.status === 'done',
      priority: form.priority,
      dueDate: form.dueDate || '',
      dueTime: form.dueTime || '',
      notes: form.notes.trim(),
      dropNote: form.status === 'dropped' ? cleanDropNote : '',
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

  const hasFilters =
    statusFilter !== 'all' ||
    orgFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    projectFilter !== 'all' ||
    priorityFilter !== 'all'

  const clearFilters = () => {
    setStatusFilter('all')
    setOrgFilter('all')
    setAssigneeFilter('all')
    setProjectFilter('all')
    setPriorityFilter('all')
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
          <div className={styles.filters}>
            <SelectInput
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER}
              className={styles.filterSelect}
            />
            <SelectInput
              aria-label="Filter by organization"
              value={orgFilter}
              onChange={(e) => handleOrgFilterChange(e.target.value)}
              options={organizationFilterOptions}
              className={styles.filterSelect}
            />
            <SelectInput
              aria-label="Filter by employee"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              options={assigneeFilterOptions}
              className={styles.filterSelect}
            />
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
            {hasFilters && (
              <button type="button" className={styles.clearFiltersBtn} onClick={clearFilters}>
                Clear
              </button>
            )}
          </div>
          <span className={styles.countMeta}>
            {filtered.length} {filtered.length === 1 ? 'task' : 'tasks'}
          </span>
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
                  const nameKey = String(task.assigneeName || '').trim().toLowerCase()
                  const assignee =
                    (task.assigneeId && employeeById[task.assigneeId]) ||
                    (nameKey && employeeByName[nameKey]) ||
                    null
                  const assigneeDisplayName = assignee?.name || task.assigneeName || ''
                  const dueDate = task.dueDate || task.date || ''
                  const isOverdue = Boolean(dueDate && dueDate < today && !isClosed)

                  return (
                    <tr key={task.id} className={isClosed ? styles.rowDone : ''}>
                      <td>
                        <div className={styles.taskCell}>
                          {status === 'dropped' ? (
                            <span className={styles.droppedDotWrap} aria-hidden="true">
                              <span className={styles.droppedDot} />
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={`${styles.checkBtn} ${isDone ? styles.checkBtnDone : ''}`}
                              onClick={() => handleToggleDone(task)}
                              aria-label={isDone ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                            >
                              {isDone && <Check size={12} strokeWidth={3} />}
                            </button>
                          )}
                          <div className={styles.taskText}>
                            <span className={styles.taskTitle}>{task.title}</span>
                            {(task.notes || task.createdByRole === 'employee') && (
                              <span className={styles.taskNotes}>
                                {[
                                  task.createdByRole === 'employee'
                                    ? `Added by ${task.createdByName || assigneeDisplayName || 'employee'}`
                                    : '',
                                  task.notes,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                            {status === 'dropped' && task.dropNote && (
                              <span className={styles.dropNoteText}>Dropped: {task.dropNote}</span>
                            )}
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
                        {assigneeDisplayName ? (
                          <div className={styles.assignee}>
                            <Avatar
                              name={assigneeDisplayName}
                              src={assignee?.photoURL}
                              size="sm"
                              viewable={false}
                            />
                            <span className={styles.assigneeName}>{assigneeDisplayName}</span>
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
                        {dueDate ? (
                          <span className={`${styles.dueDate} ${isOverdue ? styles.overdue : ''}`}>
                            <CalendarDays size={12} />
                            {formatDate(dueDate)}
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

          {form.status === 'dropped' && (
            <FormField label="Drop reason / note" htmlFor="task-drop-note" required>
              <TextareaInput
                id="task-drop-note"
                name="dropNote"
                rows={2}
                placeholder="Why is this task being dropped?"
                value={form.dropNote}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          )}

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

      <Modal
        open={Boolean(dropPrompt)}
        onClose={() => !dropPrompt?.saving && setDropPrompt(null)}
        title="Drop task"
        subtitle={dropPrompt?.task?.title || ''}
        width={420}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setDropPrompt(null)}
              disabled={dropPrompt?.saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="admin-drop-note-form" disabled={dropPrompt?.saving}>
              {dropPrompt?.saving ? 'Saving…' : 'Confirm drop'}
            </Button>
          </>
        }
      >
        <form id="admin-drop-note-form" onSubmit={handleConfirmDrop} className={styles.modalForm} noValidate>
          <FormField label="Reason / Note" htmlFor="admin-drop-reason" required>
            <TextareaInput
              id="admin-drop-reason"
              name="dropNote"
              rows={3}
              placeholder="Why is this task being dropped?"
              value={dropPrompt?.note || ''}
              onChange={(e) =>
                setDropPrompt((prev) => (prev ? { ...prev, note: e.target.value, error: '' } : null))
              }
              disabled={dropPrompt?.saving}
              autoFocus
            />
          </FormField>
          {dropPrompt?.error && <p className={styles.formError}>{dropPrompt.error}</p>}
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
