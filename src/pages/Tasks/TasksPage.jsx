import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useClients, useProjects } from '../../hooks/useCollections.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { createTask, deleteTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, timestampToISODate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  buildClientOrgLookup,
  buildTaskAssigneePayload,
  buildTaskAssignmentNotificationPatch,
  resolveEntityOrg,
  resolveProjectOrgInfo,
  resolveTaskAssignees,
  resolveTaskOrgInfo,
  taskOrgMatchesFilter,
} from '../../utils/taskAssignees.js'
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
  MultiSelectInput,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import TaskPhoneList from '../../components/tasks/TaskPhoneList/TaskPhoneList.jsx'
import TaskDetailModal from '../../components/common/TaskDetailModal/TaskDetailModal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import heading from '../../styles/headingFilter.module.css'
import phone from '../../styles/phoneList.module.css'
import styles from './TasksPage.module.css'

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do', tone: 'info' },
  { value: 'in-progress', label: 'In progress', tone: 'warning' },
  { value: 'on-hold', label: 'On hold', tone: 'purple' },
  { value: 'done', label: 'Completed', tone: 'success' },
  { value: 'dropped', label: 'Dropped', tone: 'danger' },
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
  { value: 'High', label: 'High', tone: 'danger' },
  { value: 'Medium', label: 'Medium', tone: 'warning' },
  { value: 'Low', label: 'Low', tone: 'info' },
]

const PRIORITY_FILTER = [{ value: 'all', label: 'All priorities' }, ...PRIORITY_OPTIONS]

const priorityTone = (priority) => {
  if (priority === 'High') return 'danger'
  if (priority === 'Medium') return 'warning'
  return 'neutral'
}

const VALID_STATUSES = new Set(['todo', 'in-progress', 'on-hold', 'done', 'dropped'])

const resolveStatus = (task) => {
  const raw = String(task?.status || '').trim().toLowerCase()
  if (VALID_STATUSES.has(raw)) return raw
  if (raw === 'completed' || raw === 'complete' || task?.done) return 'done'
  if (raw === 'in progress' || raw === 'inprogress' || raw === 'active') return 'in-progress'
  if (raw === 'hold' || raw === 'on hold') return 'on-hold'
  if (raw === 'drop' || raw === 'cancelled' || raw === 'canceled') return 'dropped'
  return 'todo'
}

const normalizePriority = (priority) => {
  const raw = String(priority || '').trim().toLowerCase()
  if (raw === 'high') return 'High'
  if (raw === 'low') return 'Low'
  return 'Medium'
}

const normalizeIsoDate = (raw) => {
  const match = String(raw || '').match(/^\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : ''
}

const emptyForm = () => ({
  title: '',
  projectId: '',
  organizationId: '',
  assigneeIds: [],
  status: 'todo',
  priority: 'Medium',
  dueDate: '',
  dueTime: '',
  notes: '',
  dropNote: '',
})

function TasksPage() {
  const { user } = useAuth()
  const { employees } = useEmployees()
  const { organizations } = useOrganizations()
  const { projects } = useProjects()
  const { clients } = useClients()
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
  const [detailTaskId, setDetailTaskId] = useOpenedId('task')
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
  const projectById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  )
  const projectByName = useMemo(() => {
    const map = {}
    projects.forEach((p) => {
      const key = String(p.name || '').trim().toLowerCase()
      if (key) map[key] = p
    })
    return map
  }, [projects])

  const assigneeOptions = useMemo(() => {
    const active = employees.filter((e) => e.status !== 'Inactive')
    const list = active.map((e) => ({
      value: e.id,
      label: e.name,
      sublabel: [e.code, e.department].filter(Boolean).join(' · '),
      avatar: e.photoURL || '',
      avatarName: e.name,
    }))
      ; (form.assigneeIds || []).forEach((id) => {
        if (!id || list.some((o) => o.value === id)) return
        const existing = employeeById[id]
        if (existing) {
          list.push({
            value: existing.id,
            label: `${existing.name} (Inactive)`,
            sublabel: [existing.code, existing.department].filter(Boolean).join(' · '),
            avatar: existing.photoURL || '',
            avatarName: existing.name,
          })
        }
      })
    return list
  }, [employees, employeeById, form.assigneeIds])

  const projectOptions = useMemo(() => {
    const list = [
      { value: '', label: 'No project' },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ]
    if (form.projectId && !list.some((o) => o.value === form.projectId)) {
      const editingTask = editingId ? tasks.find((t) => t.id === editingId) : null
      list.push({
        value: form.projectId,
        label: editingTask?.projectName || 'Archived project',
      })
    }
    return list
  }, [projects, form.projectId, editingId, tasks])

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
  const clientsByName = useMemo(() => buildClientOrgLookup(clients), [clients])
  const taskOrgContext = useMemo(
    () => ({
      projectsById: projectById,
      projectsByName: projectByName,
      clientsByName,
      employeesById: employeeById,
      employees,
      organizationsById: organizationById,
    }),
    [projectById, projectByName, clientsByName, employeeById, employees, organizationById],
  )
  const organizationFormOptions = useMemo(
    () => [
      { value: '', label: 'Select organization' },
      ...organizations.map((org) => ({ value: org.id, label: org.name })),
    ],
    [organizations],
  )

  const organizationFilterOptions = useMemo(() => {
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
      const resolved = resolveTaskAssignees(t, employees)
      if (
        orgFilter !== 'all' &&
        !resolved.members.some((m) => matchesOrg(m, orgFilter)) &&
        !taskOrgMatchesFilter(t, orgFilter, taskOrgContext)
      ) {
        return false
      }
      if (assigneeFilter === '__unassigned__') {
        if (!resolved.isUnassigned) return false
      } else if (assigneeFilter !== 'all' && !resolved.ids.includes(assigneeFilter)) {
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
        ...resolved.names,
        ...resolved.members.map((m) => m.organization),
        t.createdByName,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [
    tasks,
    employees,
    statusFilter,
    orgFilter,
    projectFilter,
    assigneeFilter,
    priorityFilter,
    query,
    projectById,
    matchesOrg,
    taskOrgContext,
  ])

  const openCreate = () => {
    setEditingId('')
    const initialProject = projectFilter !== 'all' ? projectById[projectFilter] : null
    const projOrg = initialProject ? resolveProjectOrgInfo(initialProject, taskOrgContext) : null
    const tabOrgId = orgFilter !== 'all' && !orgFilter.startsWith('name:') ? orgFilter : ''
    setForm({
      ...emptyForm(),
      projectId: projectFilter !== 'all' ? projectFilter : '',
      organizationId: projOrg?.primaryId || tabOrgId || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (task) => {
    const projNameKey = String(task.projectName || '').trim().toLowerCase()
    const resolvedProjectId =
      (task.projectId && projectById[task.projectId]?.id) ||
      (projNameKey && projectByName[projNameKey]?.id) ||
      task.projectId ||
      ''
    const resolved = resolveTaskAssignees(task, employees)
    const taskOrg = resolveTaskOrgInfo(task, taskOrgContext)

    setEditingId(task.id)
    setForm({
      title: task.title || '',
      projectId: resolvedProjectId,
      organizationId: task.organizationId || taskOrg.primaryId || '',
      assigneeIds: resolved.ids,
      status: resolveStatus(task),
      priority: normalizePriority(task.priority),
      dueDate: normalizeIsoDate(task.dueDate || task.date),
      dueTime: task.dueTime || task.time || '',
      notes: task.notes || task.description || '',
      dropNote: task.dropNote || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => {
      if (name === 'projectId') {
        const proj = value ? projectById[value] : null
        const projOrg = proj ? resolveProjectOrgInfo(proj, taskOrgContext) : null
        return {
          ...prev,
          projectId: value,
          ...(projOrg?.primaryId ? { organizationId: projOrg.primaryId } : {}),
        }
      }
      return { ...prev, [name]: value }
    })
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
    const assigneePayload = buildTaskAssigneePayload(form.assigneeIds, employeeById)
    const existingTask = editingId ? tasks.find((t) => t.id === editingId) : null
    const selectedOrg = form.organizationId ? organizationById[form.organizationId] : null
    const derivedProjOrg = project ? resolveProjectOrgInfo(project, taskOrgContext) : null
    const firstAssigneeOrg = assigneePayload.assigneeIds[0]
      ? resolveEntityOrg(employeeById[assigneePayload.assigneeIds[0]], organizationById)
      : null
    const resolvedOrgId =
      selectedOrg?.id || derivedProjOrg?.primaryId || firstAssigneeOrg?.id || ''
    const resolvedOrgName =
      selectedOrg?.name || derivedProjOrg?.primaryName || firstAssigneeOrg?.name || ''
    const assignedByName =
      employees.find(
        (emp) =>
          user?.email &&
          String(emp.email || '').trim().toLowerCase() === String(user.email).trim().toLowerCase(),
      )?.name ||
      user?.name ||
      ''
    const notificationPatch = buildTaskAssignmentNotificationPatch(
      existingTask,
      assigneePayload.assigneeIds,
      employees,
      assignedByName,
    )
    const payload = {
      kind: 'task',
      title: cleanTitle,
      projectId: form.projectId || '',
      projectName: project?.name || '',
      organizationId: resolvedOrgId,
      organization: resolvedOrgName,
      ...assigneePayload,
      ...notificationPatch,
      status: form.status,
      done: form.status === 'done',
      priority: form.priority,
      dueDate: form.dueDate || '',
      date: form.dueDate || '',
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
      if (detailTaskId === confirmDelete.id) setDetailTaskId('')
      setToast(`Deleted task "${confirmDelete.title}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const detailTask = useMemo(
    () => (detailTaskId ? tasks.find((t) => t.id === detailTaskId) || null : null),
    [tasks, detailTaskId],
  )
  const detailAssignees = useMemo(
    () => (detailTask ? resolveTaskAssignees(detailTask, employees) : null),
    [detailTask, employees],
  )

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
        <Button
          size="sm"
          icon={Plus}
          onClick={openCreate}
          aria-label="New task"
          data-mobile-icon=""
        >
          <span>New task</span>
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Filter by organization">
            {organizationFilterOptions.map((org) => (
              <button
                key={org.value}
                type="button"
                role="tab"
                aria-selected={orgFilter === org.value}
                className={`${styles.tab} ${orgFilter === org.value ? styles.tabActive : ''}`}
                onClick={() => handleOrgFilterChange(org.value)}
              >
                {org.label}
              </button>
            ))}
          </div>
          <div className={styles.toolbarRight}>
            {hasFilters && (
              <button type="button" className={styles.clearFiltersBtn} onClick={clearFilters}>
                Clear filters
              </button>
            )}
            <span className={styles.countMeta}>
              {filtered.length} {filtered.length === 1 ? 'task' : 'tasks'}
            </span>
          </div>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={5} label="Loading tasks" />
        ) : tasks.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={CheckSquare}
              title="No tasks yet"
              description="Create a task to track work and due dates across your team."
              action={
                <Button size="sm" icon={Plus} onClick={openCreate}>
                  New task
                </Button>
              }
            />
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${phone.headOnly}`}>
              <thead>
                <tr>
                  <th>Task</th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by project"
                      value={projectFilter}
                      onChange={(e) => setProjectFilter(e.target.value)}
                      options={projectFilterOptions}
                      triggerLabel={projectFilter === 'all' ? 'Project' : undefined}
                      searchable
                      searchPlaceholder="Search project…"
                      className={`${heading.filter} ${projectFilter !== 'all' ? heading.neutral : ''}`}
                    />
                  </th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by employee"
                      value={assigneeFilter}
                      onChange={(e) => setAssigneeFilter(e.target.value)}
                      options={assigneeFilterOptions}
                      triggerLabel={assigneeFilter === 'all' ? 'Assignee' : undefined}
                      hideTriggerAvatar
                      searchable
                      searchPlaceholder="Search employee…"
                      className={`${heading.filter} ${assigneeFilter !== 'all' ? heading.neutral : ''}`}
                    />
                  </th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by priority"
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      options={PRIORITY_FILTER}
                      triggerLabel={priorityFilter === 'all' ? 'Priority' : undefined}
                      className={`${heading.filter} ${priorityFilter !== 'all' ? heading[priorityTone(priorityFilter)] : ''}`}
                    />
                  </th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      options={STATUS_FILTER}
                      triggerLabel={statusFilter === 'all' ? 'Status' : undefined}
                      className={`${heading.filter} ${statusFilter !== 'all' ? heading[STATUS_OPTIONS.find((o) => o.value === statusFilter)?.tone] : ''}`}
                    />
                  </th>
                  <th>Due date</th>
                  <th className={styles.actionsCol} />
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={styles.emptyCell}>
                      <EmptyState
                        icon={CheckSquare}
                        title="No matching tasks"
                        description="Try clearing the filters or search keyword."
                      />
                    </td>
                  </tr>
                ) : (
                  filtered.map((task) => {
                  const status = resolveStatus(task)
                  const isDone = status === 'done'
                  const isClosed = isDone || status === 'dropped'
                  const completedDate = isDone
                    ? timestampToISODate(task.completedAt || task.updatedAt)
                    : ''
                  const project = task.projectId ? projectById[task.projectId] : null
                  const resolvedAssignees = resolveTaskAssignees(task, employees)
                  const assigneeDisplayName = resolvedAssignees.names.join(', ')
                  const dueDate = task.dueDate || task.date || ''
                  const isOverdue = Boolean(dueDate && dueDate < today && !isClosed)

                  return (
                    <tr
                      key={task.id}
                      className={`${styles.rowClickable} ${isClosed ? styles.rowDone : ''}`}
                      onClick={() => setDetailTaskId(task.id)}
                    >
                      <td>
                        <div className={styles.taskCell}>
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
                        {resolvedAssignees.members.length > 1 ? (
                          <div className={styles.assignee} title={assigneeDisplayName}>
                            <span className={styles.avatarStack}>
                              {resolvedAssignees.members.slice(0, 3).map((emp) => (
                                <span key={emp.id} className={styles.stackItem}>
                                  <Avatar name={emp.name} src={emp.photoURL} size="sm" viewable={false} />
                                </span>
                              ))}
                              {resolvedAssignees.members.length > 3 && (
                                <span className={styles.stackMore}>
                                  +{resolvedAssignees.members.length - 3}
                                </span>
                              )}
                            </span>
                            <span className={styles.assigneeName}>
                              {resolvedAssignees.members[0].name} +{resolvedAssignees.members.length - 1}
                            </span>
                          </div>
                        ) : assigneeDisplayName ? (
                          <div className={styles.assignee}>
                            <Avatar
                              name={assigneeDisplayName}
                              src={resolvedAssignees.members[0]?.photoURL}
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
                      <td onClick={(e) => e.stopPropagation()}>
                        <SelectInput
                          aria-label={`Status for ${task.title}`}
                          value={status}
                          options={STATUS_OPTIONS}
                          onChange={(e) => handleStatusChange(task, e.target.value)}
                          className={`${styles.statusSelect} ${styles[statusClassKey(status)]}`}
                        />
                      </td>
                      <td>
                        <div className={styles.dateStack}>
                          {dueDate ? (
                            <span className={`${styles.dueDate} ${isOverdue ? styles.overdue : ''}`}>
                              <CalendarDays size={12} />
                              {formatDate(dueDate)}
                            </span>
                          ) : !completedDate ? (
                            <span className={styles.muted}>—</span>
                          ) : null}
                          {completedDate && (
                            <span
                              className={styles.completedDate}
                              title={`Completed on ${formatDate(completedDate)}`}
                            >
                              <CheckCircle2 size={11} />
                              {formatDate(completedDate)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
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
                })
                )}
              </tbody>
            </table>

            {filtered.length === 0 ? (
              <div className={phone.list}>
                <EmptyState
                  icon={CheckSquare}
                  title="No matching tasks"
                  description="Try clearing the filters or search keyword."
                />
              </div>
            ) : (
              <TaskPhoneList
                today={today}
                onOpen={setDetailTaskId}
                items={filtered.map((task) => {
                  const assignees = resolveTaskAssignees(task, employees)
                  return {
                    id: task.id,
                    title: task.title,
                    project: projectById[task.projectId]?.name || task.projectName || '',
                    assignees: assignees.members.length
                      ? assignees.members
                      : assignees.names.map((name) => ({ name })),
                    status: resolveStatus(task),
                    dueDate: task.dueDate || task.date || '',
                  }
                })}
              />
            )}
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

            <FormField label="Organization" htmlFor="task-organization">
              <SelectInput
                id="task-organization"
                name="organizationId"
                value={form.organizationId}
                onChange={handleField}
                options={organizationFormOptions}
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Assignees" htmlFor="task-assignee">
            <MultiSelectInput
              id="task-assignee"
              name="assigneeIds"
              value={form.assigneeIds}
              onChange={handleField}
              options={assigneeOptions}
              placeholder="Unassigned"
              searchPlaceholder="Search employee…"
              disabled={saving}
            />
          </FormField>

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

      <TaskDetailModal
        open={Boolean(detailTask)}
        onClose={() => setDetailTaskId('')}
        task={detailTask}
        projectName={
          (detailTask?.projectId && projectById[detailTask.projectId]?.name) ||
          detailTask?.projectName ||
          ''
        }
        assignees={detailAssignees?.members || []}
        assigneeNames={detailAssignees?.names || []}
        today={today}
        canEdit
        canToggleDone
        onEdit={openEdit}
        onDelete={(t) => setConfirmDelete(t)}
        onToggleDone={handleToggleDone}
        onStatusChange={handleStatusChange}
      />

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
