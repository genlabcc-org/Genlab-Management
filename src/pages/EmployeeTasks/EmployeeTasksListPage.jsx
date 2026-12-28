import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { useAllTasks, useClients, useProjects } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { claimTask, createTask, deleteTask, unassignTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, timestampToISODate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  buildClientOrgLookup,
  isTaskAssignedToAny,
  isTaskAssignedToEmployee,
  isTaskCreatedByEmployee,
  isUnassignedTaskVisibleToEmployee,
  resolveEntityOrg,
  resolveTaskAssignees,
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
import styles from './EmployeeTasksListPage.module.css'

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do', tone: 'info' },
  { value: 'in-progress', label: 'In progress', tone: 'warning' },
  { value: 'on-hold', label: 'On hold', tone: 'purple' },
  { value: 'done', label: 'Completed', tone: 'success' },
  { value: 'dropped', label: 'Dropped', tone: 'danger' },
]

const STATUS_FILTER_OPTIONS = [{ value: 'all', label: 'All statuses' }, ...STATUS_OPTIONS]

const STATUS_LABEL = {
  todo: 'To do',
  'in-progress': 'In progress',
  'on-hold': 'On hold',
  done: 'Completed',
  dropped: 'Dropped',
}

const PRIORITY_OPTIONS = [
  { value: 'High', label: 'High', tone: 'danger' },
  { value: 'Medium', label: 'Medium', tone: 'warning' },
  { value: 'Low', label: 'Low', tone: 'info' },
]

const PRIORITY_FILTER_OPTIONS = [{ value: 'all', label: 'All priorities' }, ...PRIORITY_OPTIONS]

const priorityTone = (priority) => {
  if (priority === 'High') return 'danger'
  if (priority === 'Medium') return 'warning'
  return 'neutral'
}

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const emptyTaskForm = (dueDate = '') => ({
  title: '',
  projectId: '',
  status: 'todo',
  priority: 'Medium',
  dueDate,
  dueTime: '',
  notes: '',
  dropNote: '',
})

function EmployeeTasksListPage() {
  const { user } = useAuth()
  const { employees, loading: empLoading, error: empError } = useEmployees()
  const { projects } = useProjects()
  const { clients } = useClients()
  const { organizations } = useOrganizations()
  const { items: allItems, loading: tasksLoading, error: tasksError } = useAllTasks()
  const today = toISODate()

  const [taskScope, setTaskScope] = useState('all') // 'all' | 'mine' | 'unassigned'
  const [projectFilter, setProjectFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [startingId, setStartingId] = useState('')
  const [unassigningId, setUnassigningId] = useState('')
  const [detailTaskId, setDetailTaskId] = useOpenedId('task')
  const [createOpen, setCreateOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState('')
  const [form, setForm] = useState(() => emptyTaskForm(today))
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dropPrompt, setDropPrompt] = useState(null)
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    return email ? employees.find((e) => String(e.email || '').trim().toLowerCase() === email) : null
  }, [employees, user?.email])

  const myTeamLabel = String(me?.department || '').trim()
  const myTeamKey = myTeamLabel.toLowerCase()

  const { teamMemberIds, teamMemberNames } = useMemo(() => {
    const ids = new Set()
    const names = new Set()
    if (me?.id) ids.add(me.id)
    if (me?.name) names.add(String(me.name).trim().toLowerCase())
    if (myTeamKey) {
      employees.forEach((e) => {
        if (String(e.department || '').trim().toLowerCase() === myTeamKey) {
          if (e.id) ids.add(e.id)
          const n = String(e.name || '').trim().toLowerCase()
          if (n) names.add(n)
        }
      })
    }
    return { teamMemberIds: ids, teamMemberNames: names }
  }, [employees, me?.id, me?.name, myTeamKey])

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
  const employeesById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )
  const organizationsById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )
  const clientsByName = useMemo(() => buildClientOrgLookup(clients), [clients])
  const taskOrgContext = useMemo(
    () => ({
      projectsById: projectById,
      projectsByName: projectByName,
      clientsByName,
      employeesById,
      employees,
      organizationsById,
    }),
    [projectById, projectByName, clientsByName, employeesById, employees, organizationsById],
  )

  const assignedProjects = useMemo(() => {
    const myId = me?.id || ''
    const myNameKey = String(me?.name || '').trim().toLowerCase()
    if (!myId && !myNameKey) return []
    return projects.filter((p) => {
      if (myId) {
        if (Array.isArray(p.memberIds) && p.memberIds.includes(myId)) return true
        if (p.leadId === myId) return true
      }
      if (myNameKey) {
        if (
          Array.isArray(p.memberNames) &&
          p.memberNames.some((n) => String(n || '').trim().toLowerCase() === myNameKey)
        ) {
          return true
        }
        if (String(p.leadName || '').trim().toLowerCase() === myNameKey) return true
      }
      return false
    })
  }, [projects, me?.id, me?.name])

  const projectOptions = useMemo(() => {
    const base = [
      { value: '', label: 'No project' },
      ...assignedProjects.map((p) => ({ value: p.id, label: p.name })),
    ]
    if (form.projectId && !base.some((o) => o.value === form.projectId)) {
      const currentProj = projectById[form.projectId]
      if (currentProj) base.push({ value: currentProj.id, label: currentProj.name })
    }
    return base
  }, [assignedProjects, form.projectId, projectById])

  const teamTasks = useMemo(() => {
    const myNameKey = String(me?.name || '').trim().toLowerCase()
    return allItems
      .filter((item) => {
        if (item.kind === 'event') return false
        const resolved = resolveTaskAssignees(item, employees)
        if (resolved.isUnassigned) {
          return isUnassignedTaskVisibleToEmployee(item, me, taskOrgContext)
        }
        if (isTaskAssignedToAny(item, teamMemberIds, teamMemberNames, employees)) return true
        if (myTeamKey) {
          const itemTeam = String(item.department || item.team || '').trim().toLowerCase()
          if (itemTeam && itemTeam === myTeamKey) return true
        }
        return false
      })
      .map((item) => {
        const status = item.status || (item.done ? 'done' : 'todo')
        const resolved = resolveTaskAssignees(item, employees)
        const isMine = isTaskAssignedToEmployee(item, me, employees)
        const displayNames = resolved.names.map((n) =>
          myNameKey && n.toLowerCase() === myNameKey ? `${n} (You)` : n,
        )
        return {
          id: item.id,
          title: item.title || 'Untitled',
          date: item.dueDate || item.date || '',
          time: item.dueTime || '',
          endTime: item.endTime || '',
          status,
          done: Boolean(item.done || status === 'done'),
          priority: item.priority || 'Medium',
          projectId: item.projectId || '',
          projectName:
            (item.projectId && projectById[item.projectId]?.name) || item.projectName || '',
          assignees: resolved.members,
          assigneeNames: resolved.names,
          assigneeDisplay: displayNames.join(', '),
          assignee: resolved.members[0] || null,
          assigneeName: resolved.names.join(', '),
          seenByAssignees: item.seenByAssignees || {},
          isMine,
          isUnassigned: resolved.isUnassigned,
          createdByMe: isTaskCreatedByEmployee(item, user, me),
          assignedByName: item.assignedByName || '',
          createdByName: item.createdByName || '',
          createdByRole: item.createdByRole || '',
          createdByEmployeeId: item.createdByEmployeeId || '',
          ownerUid: item.ownerUid || '',
          createdAt: item.createdAt || 0,
          completedAt: item.completedAt || null,
          updatedAt: item.updatedAt || null,
          notes: item.notes || '',
          dropNote: item.dropNote || '',
        }
      })
  }, [
    allItems,
    employees,
    me,
    user,
    myTeamKey,
    projectById,
    taskOrgContext,
    teamMemberIds,
    teamMemberNames,
  ])

  const projectFilterOptions = useMemo(() => {
    const seen = new Map()
    let hasNone = false
    teamTasks.forEach((t) => {
      if (t.projectName) {
        const key = t.projectId || t.projectName
        if (!seen.has(key)) seen.set(key, t.projectName)
      } else {
        hasNone = true
      }
    })
    return [
      { value: 'all', label: 'All projects' },
      ...[...seen.entries()]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([value, label]) => ({ value, label })),
      ...(hasNone ? [{ value: '__none__', label: 'No project' }] : []),
    ]
  }, [teamTasks])

  const assigneeFilterOptions = useMemo(() => {
    const seen = new Map()
    let hasUnassigned = false
    teamTasks.forEach((t) => {
      if (t.isUnassigned) {
        hasUnassigned = true
      } else {
        t.assignees.forEach((emp) => {
          if (emp?.id && !seen.has(emp.id)) {
            seen.set(emp.id, {
              value: emp.id,
              label: me?.id && emp.id === me.id ? `${emp.name} (You)` : emp.name,
              avatar: emp.photoURL || '',
              avatarName: emp.name,
            })
          }
        })
      }
    })
    return [
      { value: 'all', label: 'All assignees' },
      ...(hasUnassigned ? [{ value: '__unassigned__', label: 'Unassigned' }] : []),
      ...[...seen.values()].sort((a, b) => a.label.localeCompare(b.label)),
    ]
  }, [teamTasks, me?.id])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return teamTasks.filter((t) => {
      if (taskScope === 'mine' && !t.isMine) return false
      if (taskScope === 'unassigned' && !t.isUnassigned) return false
      if (projectFilter === '__none__' && t.projectName) return false
      if (
        projectFilter !== 'all' &&
        projectFilter !== '__none__' &&
        (t.projectId || t.projectName) !== projectFilter
      ) {
        return false
      }
      if (assigneeFilter === '__unassigned__' && !t.isUnassigned) return false
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== '__unassigned__' &&
        !t.assignees.some((emp) => emp.id === assigneeFilter)
      ) {
        return false
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (!q) return true
      return [t.title, t.projectName, t.assigneeName, t.notes, t.dropNote].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [
    teamTasks,
    taskScope,
    projectFilter,
    assigneeFilter,
    priorityFilter,
    statusFilter,
    query,
  ])

  const hasFilters =
    projectFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    priorityFilter !== 'all' ||
    statusFilter !== 'all'

  const clearFilters = () => {
    setProjectFilter('all')
    setAssigneeFilter('all')
    setPriorityFilter('all')
    setStatusFilter('all')
  }

  const handleToggleDone = async (task) => {
    if (!task.isMine || task.status === 'dropped') return
    const nextDone = !task.done
    const now = Date.now()
    try {
      await updateTask(task.id, {
        done: nextDone,
        status: nextDone ? 'done' : 'todo',
        ...(me?.id ? { seenByAssignees: { ...(task.seenByAssignees || {}), [me.id]: now } } : {}),
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleStatusChange = async (task, nextStatus) => {
    if (!task.isMine) return
    if (nextStatus === 'dropped') {
      setDropPrompt({ task, note: task.dropNote || '', error: '', saving: false })
      return
    }
    const now = Date.now()
    try {
      await updateTask(task.id, {
        status: nextStatus,
        done: nextStatus === 'done',
        ...(me?.id ? { seenByAssignees: { ...(task.seenByAssignees || {}), [me.id]: now } } : {}),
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

  const handleStartTask = async (task) => {
    if (!task.isUnassigned || !me?.id || startingId) return
    setStartingId(task.id)
    try {
      const result = await claimTask(task.id, me)
      if (!result.claimed) {
        setToast(`Already assigned to ${result.claimedBy}.`)
      } else {
        setToast(`Assigned "${task.title}" to you.`)
      }
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setStartingId('')
    }
  }

  const handleUnassignTask = async (task) => {
    if (!task.isMine || task.done || task.status === 'done' || task.status === 'dropped' || unassigningId) {
      return
    }
    setUnassigningId(task.id)
    try {
      const result = await unassignTask(task.id, me || me?.name || '')
      setToast(
        result?.remainingCount > 0
          ? `Removed you from "${task.title}".`
          : `Moved "${task.title}" to Unassigned.`,
      )
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setUnassigningId('')
    }
  }

  const handleDeleteTask = async () => {
    if (!confirmDeleteTask) return
    try {
      await deleteTask(confirmDeleteTask.id)
      if (detailTaskId === confirmDeleteTask.id) setDetailTaskId('')
      setToast(`Deleted task "${confirmDeleteTask.title}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const openCreateModal = () => {
    setEditingTaskId('')
    setForm(emptyTaskForm(today))
    setFormError('')
    setCreateOpen(true)
  }

  const openEditModal = (task) => {
    if (!task?.createdByMe) return
    setEditingTaskId(task.id)
    setForm({
      title: task.title || '',
      projectId: task.projectId || '',
      status: task.status || (task.done ? 'done' : 'todo'),
      priority: task.priority || 'Medium',
      dueDate: task.date || '',
      dueTime: task.time || '',
      notes: task.notes || '',
      dropNote: task.dropNote || '',
    })
    setFormError('')
    setCreateOpen(true)
  }

  const handleFormField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleCreateSubmit = async (e) => {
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
    const myName = me?.name || user?.name || ''

    setSaving(true)
    try {
      if (editingTaskId) {
        await updateTask(editingTaskId, {
          title: cleanTitle,
          projectId: form.projectId || '',
          projectName: project?.name || '',
          status: form.status,
          done: form.status === 'done',
          priority: form.priority,
          dueDate: form.dueDate || '',
          date: form.dueDate || '',
          dueTime: form.dueTime || '',
          notes: form.notes.trim(),
          dropNote: form.status === 'dropped' ? cleanDropNote : '',
        })
        setCreateOpen(false)
        setEditingTaskId('')
        setToast(`Updated task "${cleanTitle}".`)
      } else {
        const myOrg = resolveEntityOrg(me, organizationsById)
        const payload = {
          kind: 'task',
          title: cleanTitle,
          projectId: form.projectId || '',
          projectName: project?.name || '',
          ...(myOrg.id ? { organizationId: myOrg.id } : {}),
          ...(myOrg.name ? { organization: myOrg.name } : {}),
          assigneeIds: me?.id ? [me.id] : [],
          assigneeNames: myName ? [myName] : [],
          assigneeId: me?.id || '',
          assigneeName: myName,
          createdByName: myName,
          createdByRole: 'employee',
          createdByEmployeeId: me?.id || '',
          status: form.status,
          done: form.status === 'done',
          priority: form.priority,
          dueDate: form.dueDate || '',
          dueTime: form.dueTime || '',
          notes: form.notes.trim(),
          dropNote: form.status === 'dropped' ? cleanDropNote : '',
        }
        await createTask(payload)
        setCreateOpen(false)
        setToast(`Created task "${cleanTitle}".`)
      }
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const detailTask = useMemo(
    () => (detailTaskId ? teamTasks.find((t) => t.id === detailTaskId) || null : null),
    [teamTasks, detailTaskId],
  )

  const loading = empLoading || tasksLoading
  const error = empError || tasksError

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search tasks, projects, or teammates…"
          label="Search tasks"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button
          size="sm"
          icon={Plus}
          onClick={openCreateModal}
          aria-label="New task"
          data-mobile-icon=""
        >
          <span>New task</span>
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.scopeTabs} role="tablist" aria-label="Task scope">
            <button
              type="button"
              role="tab"
              aria-selected={taskScope === 'all'}
              className={`${styles.scopeTab} ${taskScope === 'all' ? styles.scopeTabActive : ''}`}
              onClick={() => setTaskScope('all')}
            >
              All
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={taskScope === 'mine'}
              className={`${styles.scopeTab} ${taskScope === 'mine' ? styles.scopeTabActive : ''}`}
              onClick={() => setTaskScope('mine')}
            >
              My tasks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={taskScope === 'unassigned'}
              className={`${styles.scopeTab} ${taskScope === 'unassigned' ? styles.scopeTabActive : ''}`}
              onClick={() => setTaskScope('unassigned')}
            >
              Unassigned
            </button>
          </div>

          <div className={styles.toolbarRight}>
            {hasFilters && (
              <button type="button" className={styles.clearFiltersBtn} onClick={clearFilters}>
                Clear filters
              </button>
            )}
            {myTeamLabel && (
              <span className={styles.teamTag}>
                <Users size={12} />
                {myTeamLabel}
              </span>
            )}
          </div>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={5} label="Loading tasks" />
        ) : teamTasks.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={CheckSquare}
              title="No tasks yet"
              description="Create a task or check back when tasks are assigned to your team."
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
                      aria-label="Filter by assignee"
                      value={assigneeFilter}
                      onChange={(e) => setAssigneeFilter(e.target.value)}
                      options={assigneeFilterOptions}
                      triggerLabel={assigneeFilter === 'all' ? 'Assignee' : undefined}
                      hideTriggerAvatar
                      searchable
                      searchPlaceholder="Search assignee…"
                      className={`${heading.filter} ${assigneeFilter !== 'all' ? heading.neutral : ''}`}
                    />
                  </th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by priority"
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      options={PRIORITY_FILTER_OPTIONS}
                      triggerLabel={priorityFilter === 'all' ? 'Priority' : undefined}
                      className={`${heading.filter} ${priorityFilter !== 'all' ? heading[priorityTone(priorityFilter)] : ''}`}
                    />
                  </th>
                  <th className={styles.filterTh}>
                    <SelectInput
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      options={STATUS_FILTER_OPTIONS}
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
                        description="Try switching tabs or clearing your column filters."
                      />
                    </td>
                  </tr>
                ) : (
                  filtered.map((t) => {
                  const isClosed = t.done || t.status === 'dropped'
                  const isDone = t.done || t.status === 'done'
                  const completedDate = isDone
                    ? timestampToISODate(t.completedAt || t.updatedAt)
                    : ''
                  const isOverdue = Boolean(t.date && t.date < today && !isClosed)
                  const canClaim = t.isUnassigned && me?.id && !isClosed

                  return (
                    <tr
                      key={t.id}
                      className={`${styles.rowClickable} ${isClosed ? styles.rowDone : ''}`}
                      onClick={() => setDetailTaskId(t.id)}
                    >
                      <td>
                        <div className={styles.taskCell}>
                          <div className={styles.taskText}>
                            <span className={styles.taskTitle}>{t.title}</span>
                            {t.notes && <span className={styles.taskNotes}>{t.notes}</span>}
                            {t.status === 'dropped' && t.dropNote && (
                              <span className={styles.dropNoteText}>Dropped: {t.dropNote}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        {t.projectName ? (
                          <span className={styles.projectPill}>
                            <FolderKanban size={12} />
                            <span>{t.projectName}</span>
                          </span>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td>
                        {t.assignees.length > 1 ? (
                          <div className={styles.assignee} title={t.assigneeDisplay}>
                            <span className={styles.avatarStack}>
                              {t.assignees.slice(0, 3).map((emp) => (
                                <span key={emp.id} className={styles.stackItem}>
                                  <Avatar name={emp.name} src={emp.photoURL} size="sm" viewable={false} />
                                </span>
                              ))}
                              {t.assignees.length > 3 && (
                                <span className={styles.stackMore}>+{t.assignees.length - 3}</span>
                              )}
                            </span>
                            <span className={styles.assigneeName}>
                              {t.assignees[0].name}
                              {me?.id && t.assignees[0].id === me.id ? ' (You)' : ''} +{t.assignees.length - 1}
                            </span>
                          </div>
                        ) : t.assigneeName ? (
                          <div className={styles.assignee} title={t.assigneeDisplay}>
                            <Avatar
                              name={t.assigneeName}
                              src={t.assignee?.photoURL}
                              size="sm"
                              viewable={false}
                            />
                            <span className={styles.assigneeName}>{t.assigneeDisplay}</span>
                          </div>
                        ) : (
                          <span className={styles.muted}>Unassigned</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {t.isMine ? (
                          <SelectInput
                            aria-label={`Status for ${t.title}`}
                            value={t.status}
                            options={STATUS_OPTIONS}
                            onChange={(e) => handleStatusChange(t, e.target.value)}
                            className={`${styles.statusSelect} ${styles[statusClassKey(t.status)]}`}
                          />
                        ) : (
                          <span className={`${styles.readOnlyStatus} ${styles[statusClassKey(t.status)]}`}>
                            {STATUS_LABEL[t.status] || 'To do'}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className={styles.dateStack}>
                          {t.date ? (
                            <span className={`${styles.dueDate} ${isOverdue ? styles.overdue : ''}`}>
                              <CalendarDays size={12} />
                              {formatDate(t.date)}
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
                          {t.createdByMe && (
                            <>
                              <button
                                type="button"
                                className={styles.iconBtn}
                                onClick={() => openEditModal(t)}
                                aria-label={`Edit ${t.title}`}
                                title="Edit task"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                                onClick={() => setConfirmDeleteTask(t)}
                                aria-label={`Delete ${t.title}`}
                                title="Delete task"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                          {t.isMine && !isClosed && (
                            <button
                              type="button"
                              className={styles.unassignBtn}
                              onClick={() => handleUnassignTask(t)}
                              disabled={unassigningId === t.id}
                            >
                              {unassigningId === t.id ? 'Unassigning…' : 'Unassign'}
                            </button>
                          )}
                          {canClaim && (
                            <button
                              type="button"
                              className={styles.claimBtn}
                              onClick={() => handleStartTask(t)}
                              disabled={startingId === t.id}
                            >
                              {startingId === t.id ? 'Assigning…' : 'Assign to myself'}
                            </button>
                          )}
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
                  description="Try switching tabs or clearing the filters."
                />
              </div>
            ) : (
              <TaskPhoneList
                today={today}
                onOpen={setDetailTaskId}
                items={filtered.map((t) => ({
                  id: t.id,
                  title: t.title,
                  project: t.projectName,
                  assignees: t.assignees.length
                    ? t.assignees
                    : t.assigneeName
                      ? [{ name: t.assigneeName }]
                      : [],
                  status: t.done ? 'done' : t.status,
                  dueDate: t.date,
                }))}
              />
            )}
          </div>
        )}
      </section>

      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title={editingTaskId ? 'Edit task' : 'New task'}
        width={460}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setCreateOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="emp-list-task-form" disabled={saving}>
              {saving ? 'Saving…' : editingTaskId ? 'Save changes' : 'Create task'}
            </Button>
          </>
        }
      >
        <form id="emp-list-task-form" onSubmit={handleCreateSubmit} className={styles.modalForm} noValidate>
          <FormField label="Task title" htmlFor="emp-list-title" required>
            <TextInput
              id="emp-list-title"
              name="title"
              placeholder="e.g. Design landing page hero banner"
              value={form.title}
              onChange={handleFormField}
              disabled={saving}
              autoFocus
            />
          </FormField>

          <FormField label="Project" htmlFor="emp-list-project">
            <SelectInput
              id="emp-list-project"
              name="projectId"
              value={form.projectId}
              onChange={handleFormField}
              options={projectOptions}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Due date" htmlFor="emp-list-due">
              <TextInput
                id="emp-list-due"
                name="dueDate"
                type="date"
                value={form.dueDate}
                onChange={handleFormField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Time" htmlFor="emp-list-time">
              <TextInput
                id="emp-list-time"
                name="dueTime"
                type="time"
                placeholder="Optional"
                value={form.dueTime}
                onChange={handleFormField}
                disabled={saving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Priority" htmlFor="emp-list-priority">
              <SelectInput
                id="emp-list-priority"
                name="priority"
                value={form.priority}
                onChange={handleFormField}
                options={PRIORITY_OPTIONS}
                disabled={saving}
              />
            </FormField>

            <FormField label="Status" htmlFor="emp-list-status">
              <SelectInput
                id="emp-list-status"
                name="status"
                value={form.status}
                onChange={handleFormField}
                options={STATUS_OPTIONS}
                disabled={saving}
              />
            </FormField>
          </div>

          {form.status === 'dropped' && (
            <FormField label="Drop reason / note" htmlFor="emp-list-drop-note" required>
              <TextareaInput
                id="emp-list-drop-note"
                name="dropNote"
                rows={2}
                placeholder="Explain why this task is being dropped…"
                value={form.dropNote}
                onChange={handleFormField}
                disabled={saving}
              />
            </FormField>
          )}

          <FormField label="Notes" htmlFor="emp-list-notes">
            <TextareaInput
              id="emp-list-notes"
              name="notes"
              rows={2}
              placeholder="Optional details or context…"
              value={form.notes}
              onChange={handleFormField}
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
            <Button type="submit" size="sm" form="emp-list-drop-form" disabled={dropPrompt?.saving}>
              {dropPrompt?.saving ? 'Saving…' : 'Confirm drop'}
            </Button>
          </>
        }
      >
        <form id="emp-list-drop-form" onSubmit={handleConfirmDrop} className={styles.modalForm} noValidate>
          <FormField label="Reason / Note" htmlFor="emp-list-drop-reason" required>
            <TextareaInput
              id="emp-list-drop-reason"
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
        projectName={detailTask?.projectName || ''}
        assignees={detailTask?.assignees || []}
        assigneeNames={detailTask?.assigneeNames || []}
        currentEmployeeId={me?.id || ''}
        today={today}
        canEdit={Boolean(detailTask?.createdByMe)}
        canToggleDone={Boolean(detailTask?.isMine)}
        canClaim={Boolean(
          detailTask && detailTask.isUnassigned && me?.id && !detailTask.done && detailTask.status !== 'dropped',
        )}
        canUnassign={Boolean(
          detailTask && detailTask.isMine && !detailTask.done && detailTask.status !== 'dropped',
        )}
        onEdit={openEditModal}
        onDelete={(t) => setConfirmDeleteTask(t)}
        onToggleDone={handleToggleDone}
        onStatusChange={handleStatusChange}
        onClaim={handleStartTask}
        onUnassign={handleUnassignTask}
        busy={Boolean(
          detailTask && (startingId === detailTask.id || unassigningId === detailTask.id),
        )}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteTask)}
        onClose={() => setConfirmDeleteTask(null)}
        onConfirm={handleDeleteTask}
        title="Delete task"
        message={`Delete "${confirmDeleteTask?.title}"?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeTasksListPage
