import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useClients, useProjects } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { claimTask, createTask, deleteTask, unassignTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, formatTime12h, timestampToISODate, toISODate } from '../../utils/date.js'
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
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import {
  FormField,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './EmployeeTasksCalendarPage.module.css'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do', tone: 'info' },
  { value: 'in-progress', label: 'In progress', tone: 'warning' },
  { value: 'on-hold', label: 'On hold', tone: 'purple' },
  { value: 'done', label: 'Completed', tone: 'success' },
  { value: 'dropped', label: 'Dropped', tone: 'danger' },
]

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

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const pad = (n) => String(n).padStart(2, '0')
const dateToIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseIso = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function buildMonthCells(year, month) {
  const first = new Date(year, month, 1)
  const startDay = first.getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = startDay + daysInMonth > 35 ? 42 : 35
  const cells = []
  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(year, month, 1 - startDay + i)
    cells.push({
      iso: dateToIso(d),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
    })
  }
  return cells
}

function buildWeekCells(anchorIso) {
  const base = parseIso(anchorIso)
  const sunday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay())
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i)
    return {
      iso: dateToIso(d),
      day: d.getDate(),
      weekday: WEEKDAYS[d.getDay()],
      monthShort: d.toLocaleDateString('en-GB', { month: 'short' }),
    }
  })
}

function EmployeeTasksCalendarPage() {
  const { user } = useAuth()
  const { employees, loading: empLoading, error: empError } = useEmployees()
  const { projects } = useProjects()
  const { clients } = useClients()
  const { organizations } = useOrganizations()
  const { items: allItems, loading: tasksLoading, error: tasksError } = useAllTasks()

  const today = toISODate()
  const nowDate = useMemo(() => parseIso(today), [today])

  const [viewMode, setViewMode] = useState('month') // 'month' | 'week'
  const [taskScope, setTaskScope] = useState('all') // 'all' | 'mine' | 'unassigned'
  const [cursor, setCursor] = useState(() => ({ year: nowDate.getFullYear(), month: nowDate.getMonth() }))
  const [selectedDate, setSelectedDate] = useState(today)
  const [startingId, setStartingId] = useState('')
  const [unassigningId, setUnassigningId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState('')
  const [form, setForm] = useState(() => emptyTaskForm(today))
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dropPrompt, setDropPrompt] = useState(null) // { task, note, error, saving }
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

  const tasksByDate = useMemo(() => {
    const map = new Map()
    teamTasks.forEach((t) => {
      if (!t.date) return
      const list = map.get(t.date) || []
      list.push(t)
      map.set(t.date, list)
    })
    map.forEach((list) => {
      list.sort((a, b) => {
        const aClosed = a.done || a.status === 'dropped'
        const bClosed = b.done || b.status === 'dropped'
        if (aClosed !== bClosed) return aClosed ? 1 : -1
        const timeCmp = (a.time || '99:99').localeCompare(b.time || '99:99')
        if (timeCmp !== 0) return timeCmp
        if (a.isMine !== b.isMine) return a.isMine ? -1 : 1
        return a.title.localeCompare(b.title)
      })
    })
    return map
  }, [teamTasks])

  const unscheduledTasks = useMemo(
    () => teamTasks.filter((t) => !t.date && !t.done && t.status !== 'dropped'),
    [teamTasks],
  )

  const monthCells = useMemo(() => buildMonthCells(cursor.year, cursor.month), [cursor])
  const weekCells = useMemo(() => buildWeekCells(selectedDate), [selectedDate])

  const headerTitle = useMemo(() => {
    if (viewMode === 'week') {
      const first = weekCells[0]
      const last = weekCells[6]
      return `${first.day} ${first.monthShort} – ${last.day} ${last.monthShort} ${parseIso(last.iso).getFullYear()}`
    }
    return new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    })
  }, [viewMode, cursor, weekCells])

  const shiftPeriod = (delta) => {
    if (viewMode === 'week') {
      const d = parseIso(selectedDate)
      d.setDate(d.getDate() + delta * 7)
      setSelectedDate(dateToIso(d))
      setCursor({ year: d.getFullYear(), month: d.getMonth() })
      return
    }
    const d = new Date(cursor.year, cursor.month + delta, 1)
    setCursor({ year: d.getFullYear(), month: d.getMonth() })
  }

  const jumpToday = () => {
    const d = parseIso(today)
    setCursor({ year: d.getFullYear(), month: d.getMonth() })
    setSelectedDate(today)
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
      setDropPrompt((prev) => (prev ? { ...prev, error: 'Please add a reason for dropping this task.' } : null))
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
      setToast(`Deleted task "${confirmDeleteTask.title}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const openCreateModal = () => {
    setEditingTaskId('')
    setForm(emptyTaskForm(selectedDate))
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
        if (form.dueDate) {
          const d = parseIso(form.dueDate)
          setSelectedDate(form.dueDate)
          setCursor({ year: d.getFullYear(), month: d.getMonth() })
        }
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
        if (form.dueDate) {
          const d = parseIso(form.dueDate)
          setSelectedDate(form.dueDate)
          setCursor({ year: d.getFullYear(), month: d.getMonth() })
        }
        setCreateOpen(false)
        setToast(`Created task "${cleanTitle}".`)
      }
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const selectedDayTasks = useMemo(() => {
    const list = tasksByDate.get(selectedDate) || []
    if (taskScope === 'mine') return list.filter((t) => t.isMine)
    if (taskScope === 'unassigned') return list.filter((t) => t.isUnassigned)
    return list
  }, [tasksByDate, selectedDate, taskScope])
  const visibleUnscheduledTasks = useMemo(() => {
    if (taskScope === 'mine') return unscheduledTasks.filter((t) => t.isMine)
    if (taskScope === 'unassigned') return unscheduledTasks.filter((t) => t.isUnassigned)
    return unscheduledTasks
  }, [unscheduledTasks, taskScope])
  const selectedDayLabel = useMemo(() => {
    const d = parseIso(selectedDate)
    return d.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  }, [selectedDate])

  const loading = empLoading || tasksLoading
  const error = empError || tasksError

  const dotClassFor = (task) => {
    if (task.status === 'dropped') return styles.dotDropped
    if (task.status === 'done' || task.done) return styles.dotDone
    if (task.status === 'on-hold') return styles.dotHold
    if (task.status === 'in-progress') return styles.dotProgress
    return styles.dotTodo
  }

  const renderTaskRow = (t) => {
    const isDone = t.done || t.status === 'done'
    const isClosed = isDone || t.status === 'dropped'
    const completedDate = isDone ? timestampToISODate(t.completedAt || t.updatedAt) : ''
    const ownerLabel = t.assigneeDisplay || 'Unassigned'
    const canClaim = t.isUnassigned && me?.id && !isClosed

    return (
      <li key={t.id} className={styles.agendaItem}>
        <div className={styles.agendaLine}>
          <span className={styles.staticDotWrap} aria-hidden="true">
            <span className={`${styles.chipDot} ${dotClassFor(t)}`} />
          </span>

          <p className={styles.agendaInline} title={[t.title, t.projectName, ownerLabel].filter(Boolean).join(' · ')}>
            <span className={`${styles.agendaItemTitle} ${isClosed ? styles.strike : ''}`}>
              {t.title}
            </span>
            {t.projectName && (
              <>
                <span className={styles.inlineSep}>·</span>
                <span className={styles.inlineMeta}>{t.projectName}</span>
              </>
            )}
            <span className={styles.inlineSep}>·</span>
            <span className={t.assigneeName ? styles.inlineName : styles.inlineUnassigned}>
              {ownerLabel}
            </span>
          </p>
        </div>

        <div className={styles.agendaSubRow}>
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

          {t.time && (
            <span className={styles.inlineTime}>
              {formatTime12h(t.time)}
              {t.endTime ? ` – ${formatTime12h(t.endTime)}` : ''}
            </span>
          )}

          {completedDate && (
            <span
              className={styles.completedDate}
              title={`Completed on ${formatDate(completedDate)}`}
            >
              <CheckCircle2 size={11} />
              <span>{formatDate(completedDate)}</span>
            </span>
          )}

          <div className={styles.agendaActions}>
            {t.createdByMe && (
              <>
                <button
                  type="button"
                  className={styles.editBtn}
                  onClick={() => openEditModal(t)}
                  aria-label={`Edit ${t.title}`}
                  title="Edit task"
                >
                  <Pencil size={12} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className={styles.deleteBtn}
                  onClick={() => setConfirmDeleteTask(t)}
                  aria-label={`Delete ${t.title}`}
                  title="Delete task"
                >
                  <Trash2 size={12} />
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
                className={styles.startBtn}
                onClick={() => handleStartTask(t)}
                disabled={startingId === t.id}
              >
                {startingId === t.id ? 'Assigning…' : 'Assign to myself'}
              </button>
            )}
          </div>
        </div>

        {t.status === 'dropped' && t.dropNote && (
          <p className={styles.dropNoteText}>Dropped: {t.dropNote}</p>
        )}
      </li>
    )
  }

  return (
    <div className={styles.page}>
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

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={5} label="Loading your tasks" />
      ) : (
        <div className={styles.layout}>
          <section className={styles.calendarCard}>
            <header className={styles.calHeader}>
              <div className={styles.calNav}>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => shiftPeriod(-1)}
                  aria-label={viewMode === 'week' ? 'Previous week' : 'Previous month'}
                >
                  <ChevronLeft size={16} />
                </button>
                <button type="button" className={styles.todayBtn} onClick={jumpToday}>
                  Today
                </button>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => shiftPeriod(1)}
                  aria-label={viewMode === 'week' ? 'Next week' : 'Next month'}
                >
                  <ChevronRight size={16} />
                </button>
                <h2 className={styles.calTitle}>{headerTitle}</h2>
              </div>

              <div className={styles.headerRight}>
                {myTeamLabel && (
                  <span className={styles.teamTag}>
                    <Users size={12} />
                    {myTeamLabel}
                  </span>
                )}
                <div className={styles.pillGroup} role="tablist" aria-label="Calendar view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'month'}
                    className={`${styles.pillBtn} ${viewMode === 'month' ? styles.pillBtnActive : ''}`}
                    onClick={() => setViewMode('month')}
                  >
                    Month
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'week'}
                    className={`${styles.pillBtn} ${viewMode === 'week' ? styles.pillBtnActive : ''}`}
                    onClick={() => setViewMode('week')}
                  >
                    Week
                  </button>
                </div>
              </div>
            </header>

            {viewMode === 'month' ? (
              <div className={styles.monthWrap}>
                <div className={styles.weekdayRow}>
                  {WEEKDAYS.map((day) => (
                    <div key={day} className={styles.weekdayCell}>
                      {day}
                    </div>
                  ))}
                </div>

                <div className={styles.monthGrid}>
                  {monthCells.map((cell) => {
                    const dayTasks = tasksByDate.get(cell.iso) || []
                    const isToday = cell.iso === today
                    const isSelected = cell.iso === selectedDate
                    return (
                      <div
                        key={cell.iso}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedDate(cell.iso)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedDate(cell.iso)
                          }
                        }}
                        className={`${styles.dayCell} ${!cell.inMonth ? styles.dayOutside : ''} ${isSelected ? styles.daySelected : ''
                          }`}
                      >
                        <div className={styles.dayTop}>
                          <span
                            className={`${styles.dayNum} ${isToday ? styles.dayNumToday : ''}`}
                          >
                            {cell.day}
                          </span>
                        </div>

                        <div className={styles.chipList}>
                          {dayTasks.slice(0, 2).map((t) => (
                            <span
                              key={t.id}
                              className={`${styles.chip} ${t.done || t.status === 'dropped' ? styles.chipDone : ''
                                }`}
                              title={`${t.title}${t.assigneeName ? ` — ${t.assigneeName}` : ''}`}
                            >
                              <span className={`${styles.chipDot} ${dotClassFor(t)}`} aria-hidden="true" />
                              <span className={styles.chipText}>{t.title}</span>
                            </span>
                          ))}
                          {dayTasks.length > 2 && (
                            <span className={styles.moreChip}>+{dayTasks.length - 2}</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className={styles.weekGrid}>
                {weekCells.map((cell) => {
                  const dayTasks = tasksByDate.get(cell.iso) || []
                  const isToday = cell.iso === today
                  const isSelected = cell.iso === selectedDate
                  return (
                    <div
                      key={cell.iso}
                      className={`${styles.weekCol} ${isSelected ? styles.weekColSelected : ''}`}
                      onClick={() => setSelectedDate(cell.iso)}
                    >
                      <div className={styles.weekColHead}>
                        <span className={styles.weekDayName}>{cell.weekday}</span>
                        <span
                          className={`${styles.weekDayNum} ${isToday ? styles.dayNumToday : ''}`}
                        >
                          {cell.day}
                        </span>
                      </div>

                      <div className={styles.weekList}>
                        {dayTasks.length === 0 ? (
                          <p className={styles.weekEmpty}>—</p>
                        ) : (
                          dayTasks.map((t) => (
                            <div
                              key={t.id}
                              className={`${styles.weekCard} ${t.done || t.status === 'dropped' ? styles.chipDone : ''
                                }`}
                            >
                              <span className={styles.weekCardTitle}>{t.title}</span>
                              {(t.assigneeName || t.projectName) && (
                                <span className={styles.weekCardMeta}>
                                  {[t.assigneeName, t.projectName].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <aside className={styles.sideCol}>
            <section className={styles.agendaCard}>
              <div className={styles.scopeTabs} role="tablist" aria-label="Filter tasks">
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

              <div className={styles.agendaHead}>
                <h3 className={styles.agendaTitle}>{selectedDayLabel}</h3>
                <span className={styles.headDate}>
                  {selectedDayTasks.length} {selectedDayTasks.length === 1 ? 'task' : 'tasks'}
                </span>
              </div>

              {selectedDayTasks.length === 0 ? (
                <div className={styles.agendaEmpty}>
                  <CalendarDays size={20} className={styles.agendaEmptyIcon} />
                  <p className={styles.agendaEmptyTitle}>
                    {taskScope === 'mine'
                      ? 'No tasks assigned to you on this day'
                      : taskScope === 'unassigned'
                        ? 'No unassigned tasks on this day'
                        : myTeamLabel
                          ? `No tasks for ${myTeamLabel} on this day`
                          : 'No tasks assigned for this day'}
                  </p>
                </div>
              ) : (
                <ul className={styles.agendaList}>
                  {selectedDayTasks.map(renderTaskRow)}
                </ul>
              )}
            </section>

            {visibleUnscheduledTasks.length > 0 && (
              <section className={styles.agendaCard}>
                <div className={styles.agendaHead}>
                  <h3 className={styles.agendaTitle}>No due date</h3>
                  <span className={styles.headDate}>{visibleUnscheduledTasks.length}</span>
                </div>
                <ul className={styles.agendaList}>
                  {visibleUnscheduledTasks.map(renderTaskRow)}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}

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
            <Button type="submit" size="sm" form="emp-task-form" disabled={saving}>
              {saving ? 'Saving…' : editingTaskId ? 'Save changes' : 'Create task'}
            </Button>
          </>
        }
      >
        <form id="emp-task-form" onSubmit={handleCreateSubmit} className={styles.modalForm} noValidate>
          <FormField label="Task title" htmlFor="emp-task-title" required>
            <TextInput
              id="emp-task-title"
              name="title"
              placeholder="e.g. Design landing page hero banner"
              value={form.title}
              onChange={handleFormField}
              disabled={saving}
              autoFocus
            />
          </FormField>

          <FormField label="Project" htmlFor="emp-task-project">
            <SelectInput
              id="emp-task-project"
              name="projectId"
              value={form.projectId}
              onChange={handleFormField}
              options={projectOptions}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Due date" htmlFor="emp-task-due">
              <TextInput
                id="emp-task-due"
                name="dueDate"
                type="date"
                value={form.dueDate}
                onChange={handleFormField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Time" htmlFor="emp-task-time">
              <TextInput
                id="emp-task-time"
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
            <FormField label="Priority" htmlFor="emp-task-priority">
              <SelectInput
                id="emp-task-priority"
                name="priority"
                value={form.priority}
                onChange={handleFormField}
                options={PRIORITY_OPTIONS}
                disabled={saving}
              />
            </FormField>

            <FormField label="Status" htmlFor="emp-task-status">
              <SelectInput
                id="emp-task-status"
                name="status"
                value={form.status}
                onChange={handleFormField}
                options={STATUS_OPTIONS}
                disabled={saving}
              />
            </FormField>
          </div>

          {form.status === 'dropped' && (
            <FormField label="Drop reason / note" htmlFor="emp-task-drop-note" required>
              <TextareaInput
                id="emp-task-drop-note"
                name="dropNote"
                rows={2}
                placeholder="Explain why this task is being dropped…"
                value={form.dropNote}
                onChange={handleFormField}
                disabled={saving}
              />
            </FormField>
          )}

          <FormField label="Notes" htmlFor="emp-task-notes">
            <TextareaInput
              id="emp-task-notes"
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
            <Button type="submit" size="sm" form="emp-drop-note-form" disabled={dropPrompt?.saving}>
              {dropPrompt?.saving ? 'Saving…' : 'Confirm drop'}
            </Button>
          </>
        }
      >
        <form id="emp-drop-note-form" onSubmit={handleConfirmDrop} className={styles.modalForm} noValidate>
          <FormField label="Reason / Note" htmlFor="emp-drop-reason" required>
            <TextareaInput
              id="emp-drop-reason"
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

export default EmployeeTasksCalendarPage
