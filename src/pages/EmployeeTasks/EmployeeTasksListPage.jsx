import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  Check,
  CheckSquare,
  FolderKanban,
  Plus,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useProjects } from '../../hooks/useCollections.js'
import { claimTask, createTask, unassignTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  isTaskAssignedToAny,
  isTaskAssignedToEmployee,
  resolveTaskAssignees,
} from '../../utils/taskAssignees.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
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
import TaskDetailModal from '../../components/common/TaskDetailModal/TaskDetailModal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './EmployeeTasksListPage.module.css'

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'on-hold', label: 'On hold' },
  { value: 'done', label: 'Completed' },
  { value: 'dropped', label: 'Dropped' },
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
  { value: 'High', label: 'High' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Low', label: 'Low' },
]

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
  const { items: allItems, loading: tasksLoading, error: tasksError } = useAllTasks()
  const today = toISODate()

  const [taskScope, setTaskScope] = useState('all') // 'all' | 'mine' | 'unassigned'
  const [statusFilter, setStatusFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [startingId, setStartingId] = useState('')
  const [unassigningId, setUnassigningId] = useState('')
  const [detailTaskId, setDetailTaskId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(() => emptyTaskForm(today))
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dropPrompt, setDropPrompt] = useState(null)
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

  const projectOptions = useMemo(
    () => [
      { value: '', label: 'No project' },
      ...assignedProjects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [assignedProjects],
  )

  const teamTasks = useMemo(() => {
    const myNameKey = String(me?.name || '').trim().toLowerCase()
    return allItems
      .filter((item) => {
        if (item.kind === 'event') return false
        const resolved = resolveTaskAssignees(item, employees)
        if (resolved.isUnassigned) return true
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
          assignedByName: item.assignedByName || '',
          createdByName: item.createdByName || '',
          createdByRole: item.createdByRole || '',
          createdAt: item.createdAt || 0,
          notes: item.notes || '',
          dropNote: item.dropNote || '',
        }
      })
  }, [
    allItems,
    employees,
    me,
    myTeamKey,
    projectById,
    teamMemberIds,
    teamMemberNames,
  ])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return teamTasks.filter((t) => {
      if (taskScope === 'mine' && !t.isMine) return false
      if (taskScope === 'unassigned' && !t.isUnassigned) return false
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (!q) return true
      return [t.title, t.projectName, t.assigneeName, t.notes, t.dropNote].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [teamTasks, taskScope, statusFilter, query])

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

  const openCreateModal = () => {
    setForm(emptyTaskForm(today))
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
    const payload = {
      kind: 'task',
      title: cleanTitle,
      projectId: form.projectId || '',
      projectName: project?.name || '',
      assigneeIds: me?.id ? [me.id] : [],
      assigneeNames: myName ? [myName] : [],
      assigneeId: me?.id || '',
      assigneeName: myName,
      createdByName: myName,
      createdByRole: 'employee',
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
      await createTask(payload)
      setCreateOpen(false)
      setToast(`Created task "${cleanTitle}".`)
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

  const dotClassFor = (task) => {
    if (task.status === 'dropped') return styles.dotDropped
    if (task.status === 'done' || task.done) return styles.dotDone
    if (task.status === 'on-hold') return styles.dotHold
    if (task.status === 'in-progress') return styles.dotProgress
    return styles.dotTodo
  }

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
        <Button icon={Plus} onClick={openCreateModal}>
          New task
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
            {myTeamLabel && (
              <span className={styles.teamTag}>
                <Users size={12} />
                {myTeamLabel}
              </span>
            )}
            <SelectInput
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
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
              title={teamTasks.length ? 'No matching tasks' : 'No tasks yet'}
              description={
                teamTasks.length
                  ? 'Try switching tabs or clearing your filter.'
                  : 'Create a task or check back when tasks are assigned to your team.'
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
                {filtered.map((t) => {
                  const isClosed = t.done || t.status === 'dropped'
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
                          {t.isMine && t.status !== 'dropped' ? (
                            <button
                              type="button"
                              className={`${styles.checkBtn} ${t.done ? styles.checkBtnDone : ''}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                handleToggleDone(t)
                              }}
                              aria-label={t.done ? `Mark "${t.title}" incomplete` : `Complete "${t.title}"`}
                            >
                              {t.done && <Check size={12} strokeWidth={3} />}
                            </button>
                          ) : (
                            <span className={styles.staticDotWrap} aria-hidden="true">
                              <span className={`${styles.statusDot} ${dotClassFor(t)}`} />
                            </span>
                          )}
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
                        {t.date ? (
                          <span className={`${styles.dueDate} ${isOverdue ? styles.overdue : ''}`}>
                            <CalendarDays size={12} />
                            {formatDate(t.date)}
                          </span>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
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
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="New task"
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
              {saving ? 'Saving…' : 'Create task'}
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
        canToggleDone={Boolean(detailTask?.isMine)}
        canClaim={Boolean(
          detailTask && detailTask.isUnassigned && me?.id && !detailTask.done && detailTask.status !== 'dropped',
        )}
        canUnassign={Boolean(
          detailTask && detailTask.isMine && !detailTask.done && detailTask.status !== 'dropped',
        )}
        onToggleDone={handleToggleDone}
        onClaim={handleStartTask}
        onUnassign={handleUnassignTask}
        busy={Boolean(
          detailTask && (startingId === detailTask.id || unassigningId === detailTask.id),
        )}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeTasksListPage
