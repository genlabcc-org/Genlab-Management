import { useCallback, useMemo, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useProjects } from '../../hooks/useCollections.js'
import { createTask, deleteTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, formatTime12h, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { buildTaskAssigneePayload, resolveTaskAssignees } from '../../utils/taskAssignees.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import {
  FormField,
  MultiSelectInput,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './PlannerPage.module.css'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const GENERAL_PROJECT_KEY = '__general__'

const STATUS_LABEL = {
  todo: 'To do',
  'in-progress': 'In progress',
  'on-hold': 'On hold',
  done: 'Done',
  dropped: 'Dropped',
}

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const KIND_OPTIONS = [
  { value: 'task', label: 'Task' },
  { value: 'event', label: 'Calendar Event / Meeting' },
]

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
      isWeekend: d.getDay() === 0 || d.getDay() === 6,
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
      isWeekend: d.getDay() === 0 || d.getDay() === 6,
    }
  })
}

const emptyEventForm = (date, projectId = '') => ({
  kind: 'task',
  title: '',
  dueDate: date || toISODate(),
  dueTime: '',
  endTime: '',
  projectId,
  assigneeIds: [],
  notes: '',
})

function PlannerPage() {
  const { employees } = useEmployees()
  const { projects, loading: projectsLoading, error: projectsError } = useProjects()
  const { items: taskItems, loading: tasksLoading, error: tasksError } = useAllTasks()

  const today = toISODate()
  const nowDate = useMemo(() => parseIso(today), [today])

  const [viewMode, setViewMode] = useState('month') // 'month' | 'week'
  const [cursor, setCursor] = useState(() => ({ year: nowDate.getFullYear(), month: nowDate.getMonth() }))
  const [selectedDate, setSelectedDate] = useState(today)
  const [selectedProjectKey, setSelectedProjectKey] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(() => emptyEventForm(today))
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const loading = projectsLoading || tasksLoading
  const error = projectsError || tasksError

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )
  const projectById = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  )

  const assigneeOptions = useMemo(() => {
    const active = employees.filter((e) => e.status !== 'Inactive')
    const list = active.map((e) => ({
      value: e.id,
      label: e.name,
      sublabel: [e.code, e.department].filter(Boolean).join(' · '),
      avatar: e.photoURL || '',
      avatarName: e.name,
    }))
    ;(form.assigneeIds || []).forEach((id) => {
      if (id && !list.some((opt) => opt.value === id) && employeeById[id]) {
        const e = employeeById[id]
        list.push({
          value: e.id,
          label: `${e.name} (Inactive)`,
          sublabel: [e.code, e.department].filter(Boolean).join(' · '),
          avatar: e.photoURL || '',
          avatarName: e.name,
        })
      }
    })
    return list
  }, [employees, form.assigneeIds, employeeById])

  const projectOptions = useMemo(
    () => [
      { value: '', label: 'General (No project)' },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects],
  )

  const monthCells = useMemo(() => buildMonthCells(cursor.year, cursor.month), [cursor])
  const weekCells = useMemo(() => buildWeekCells(selectedDate), [selectedDate])

  // Normalize every task/event once for fast grouping
  const normalizedTasks = useMemo(
    () =>
      taskItems.map((item) => {
        const status = item.status || (item.done ? 'done' : 'todo')
        const done = Boolean(item.done || status === 'done')
        const resolved = resolveTaskAssignees(item, employees)
        return {
          id: item.id,
          kind: item.kind === 'event' ? 'event' : 'task',
          title: item.title || 'Untitled',
          date: item.dueDate || item.date || '',
          time: item.dueTime || '',
          endTime: item.endTime || '',
          status,
          done,
          projectId: item.projectId || '',
          projectName:
            (item.projectId && projectById[item.projectId]?.name) || item.projectName || '',
          assignees: resolved.members,
          assigneeNames: resolved.names,
          assignee: resolved.members[0] || null,
          assigneeName: resolved.names.join(', '),
          notes: item.notes || '',
          raw: item,
        }
      }),
    [taskItems, projectById, employees],
  )

  // Compute the projects active/scheduled on a given ISO date, along with their tasks for that date.
  const getProjectsForDate = useCallback(
    (iso) => {
      const groups = new Map()

      const ensureGroup = (key, meta) => {
        if (!groups.has(key)) {
          groups.set(key, {
            key,
            projectId: meta.projectId || '',
            name: meta.name,
            status: meta.status || '',
            client: meta.client || '',
            isStartToday: Boolean(meta.isStartToday),
            isDueToday: Boolean(meta.isDueToday),
            tasks: [],
            seenTaskIds: new Set(),
          })
        }
        return groups.get(key)
      }

      // 1. Show projects only on their exact Start date or Deadline (Due date)
      projects.forEach((p) => {
        const startsOn = Boolean(p.startDate && p.startDate === iso)
        const endsOn = Boolean(p.dueDate && p.dueDate === iso)
        if (startsOn || endsOn) {
          ensureGroup(p.id, {
            projectId: p.id,
            name: p.name,
            status: p.status || 'Active',
            client: p.client || '',
            isStartToday: startsOn,
            isDueToday: endsOn,
          })
        }
      })

      // 2. Show projects on dates that have tasks / events scheduled on that date
      normalizedTasks.forEach((t) => {
        if (t.date !== iso) return
        const proj = t.projectId ? projectById[t.projectId] : null
        const key = proj ? proj.id : t.projectName ? `name:${t.projectName}` : GENERAL_PROJECT_KEY
        const group = ensureGroup(key, {
          projectId: proj?.id || '',
          name: proj?.name || t.projectName || 'General',
          status: proj?.status || '',
          client: proj?.client || '',
          isStartToday: Boolean(proj?.startDate && proj.startDate === iso),
          isDueToday: Boolean(proj?.dueDate && proj.dueDate === iso),
        })
        if (!group.seenTaskIds.has(t.id)) {
          group.seenTaskIds.add(t.id)
          group.tasks.push(t)
        }
      })

      const list = [...groups.values()].map((g) => ({
        ...g,
        tasks: [...g.tasks].sort((a, b) => {
          if (a.done !== b.done) return a.done ? 1 : -1
          return (a.time || '99:99').localeCompare(b.time || '99:99')
        }),
      }))

      return list.sort((a, b) => {
        if (a.key === GENERAL_PROJECT_KEY) return 1
        if (b.key === GENERAL_PROJECT_KEY) return -1
        return a.name.localeCompare(b.name)
      })
    },
    [projects, normalizedTasks, projectById],
  )

  // Precompute project lists for all visible dates in current Month or Week view
  const visibleDates = useMemo(
    () => (viewMode === 'week' ? weekCells.map((c) => c.iso) : monthCells.map((c) => c.iso)),
    [viewMode, weekCells, monthCells],
  )

  const projectsByVisibleDate = useMemo(() => {
    const map = new Map()
    visibleDates.forEach((iso) => {
      map.set(iso, getProjectsForDate(iso))
    })
    return map
  }, [visibleDates, getProjectsForDate])

  const selectedDayProjects = useMemo(
    () => getProjectsForDate(selectedDate),
    [getProjectsForDate, selectedDate],
  )

  const activeProjectGroup = useMemo(
    () =>
      selectedProjectKey
        ? selectedDayProjects.find((g) => g.key === selectedProjectKey) || null
        : null,
    [selectedProjectKey, selectedDayProjects],
  )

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

  const selectDate = (iso) => {
    setSelectedDate(iso)
    setSelectedProjectKey(null)
  }

  const shiftPeriod = (delta) => {
    if (viewMode === 'week') {
      const d = parseIso(selectedDate)
      d.setDate(d.getDate() + delta * 7)
      const nextIso = dateToIso(d)
      setSelectedDate(nextIso)
      setSelectedProjectKey(null)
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
    setSelectedProjectKey(null)
  }

  const openCreate = (targetDate = selectedDate, projectId = '') => {
    setEditingId('')
    setForm(emptyEventForm(targetDate, projectId))
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (entry) => {
    if (!entry.raw) return
    const item = entry.raw
    const resolved = resolveTaskAssignees(item, employees)
    setEditingId(item.id)
    setForm({
      kind: item.kind === 'event' ? 'event' : 'task',
      title: item.title || '',
      dueDate: item.dueDate || item.date || selectedDate,
      dueTime: item.dueTime || '',
      endTime: item.endTime || '',
      projectId: item.projectId || '',
      assigneeIds: resolved.ids,
      notes: item.notes || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleToggleDone = async (entry) => {
    if (!entry.raw || entry.status === 'dropped') return
    const nextDone = !entry.done
    try {
      await updateTask(entry.raw.id, {
        done: nextDone,
        status: nextDone ? 'done' : 'todo',
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanTitle = form.title.trim()
    if (!cleanTitle) {
      setFormError('Title is required.')
      return
    }
    if (!form.dueDate) {
      setFormError('Date is required.')
      return
    }
    const project = form.projectId ? projectById[form.projectId] : null
    const assigneePayload = buildTaskAssigneePayload(form.assigneeIds, employeeById)
    const existingItem = editingId ? taskItems.find((t) => t.id === editingId) : null
    const prevIds = new Set(resolveTaskAssignees(existingItem, employees).ids)
    const newlyAddedIds = assigneePayload.assigneeIds.filter((id) => !prevIds.has(id))
    const prevSeenMap =
      existingItem?.seenByAssignees && typeof existingItem.seenByAssignees === 'object'
        ? { ...existingItem.seenByAssignees }
        : {}
    newlyAddedIds.forEach((id) => {
      delete prevSeenMap[id]
    })
    const payload = {
      kind: form.kind,
      title: cleanTitle,
      dueDate: form.dueDate,
      date: form.dueDate,
      dueTime: form.dueTime || '',
      endTime: form.endTime || '',
      projectId: form.projectId || '',
      projectName: project?.name || '',
      ...assigneePayload,
      ...(newlyAddedIds.length > 0
        ? {
            assignedByRole: 'admin',
            assignedAt: Date.now(),
            seenByAssigneeAt: null,
            seenByAssignees: prevSeenMap,
          }
        : {}),
      notes: form.notes.trim(),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateTask(editingId, payload)
        setToast(`Updated "${cleanTitle}".`)
      } else {
        await createTask(payload)
        setToast(`Scheduled "${cleanTitle}" on ${formatDate(form.dueDate)}.`)
      }
      setSelectedDate(form.dueDate)
      const d = parseIso(form.dueDate)
      setCursor({ year: d.getFullYear(), month: d.getMonth() })
      setModalOpen(false)
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete?.raw) return
    try {
      await deleteTask(confirmDelete.raw.id)
      setToast(`Deleted "${confirmDelete.title}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const selectedDayLabel = useMemo(() => {
    const d = parseIso(selectedDate)
    return d.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  }, [selectedDate])

  return (
    <div className={styles.page}>
      <TopbarActions>
        <Button
          icon={Plus}
          onClick={() => openCreate(selectedDate, activeProjectGroup?.projectId || '')}
        >
          Add task / event
        </Button>
      </TopbarActions>

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={5} label="Loading planner" />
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

              <div className={styles.calControls}>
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
                    const dayProjects = projectsByVisibleDate.get(cell.iso) || []
                    const isToday = cell.iso === today
                    const isSelected = cell.iso === selectedDate
                    return (
                      <div
                        key={cell.iso}
                        role="button"
                        tabIndex={0}
                        onClick={() => selectDate(cell.iso)}
                        onDoubleClick={() => openCreate(cell.iso)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            selectDate(cell.iso)
                          }
                        }}
                        className={`${styles.dayCell} ${!cell.inMonth ? styles.dayOutside : ''} ${cell.isWeekend ? styles.dayWeekend : ''
                          } ${isSelected ? styles.daySelected : ''}`}
                      >
                        <div className={styles.dayTop}>
                          <span
                            className={`${styles.dayNum} ${isToday ? styles.dayNumToday : ''}`}
                          >
                            {cell.day}
                          </span>
                          <button
                            type="button"
                            className={styles.quickAddBtn}
                            onClick={(e) => {
                              e.stopPropagation()
                              selectDate(cell.iso)
                              openCreate(cell.iso)
                            }}
                            aria-label={`Add task on ${cell.iso}`}
                            title="Add task or event"
                          >
                            <Plus size={12} />
                          </button>
                        </div>

                        <div className={styles.chipList}>
                          {dayProjects.slice(0, 2).map((proj) => (
                            <span key={proj.key} className={styles.chip} title={proj.name}>
                              <span
                                className={`${styles.chipDot} ${proj.isDueToday
                                  ? styles.chipDotDue
                                  : proj.isStartToday
                                    ? styles.chipDotStart
                                    : ''
                                  }`}
                                aria-hidden="true"
                              />
                              <span className={styles.chipText}>{proj.name}</span>
                            </span>
                          ))}
                          {dayProjects.length > 2 && (
                            <span className={styles.moreChip}>+{dayProjects.length - 2}</span>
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
                  const dayProjects = projectsByVisibleDate.get(cell.iso) || []
                  const isToday = cell.iso === today
                  const isSelected = cell.iso === selectedDate
                  return (
                    <div
                      key={cell.iso}
                      className={`${styles.weekCol} ${isSelected ? styles.weekColSelected : ''}`}
                      onClick={() => selectDate(cell.iso)}
                    >
                      <div className={styles.weekColHead}>
                        <div>
                          <span className={styles.weekDayName}>{cell.weekday}</span>
                          <span
                            className={`${styles.weekDayNum} ${isToday ? styles.dayNumToday : ''}`}
                          >
                            {cell.day}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={styles.weekAddBtn}
                          onClick={(e) => {
                            e.stopPropagation()
                            selectDate(cell.iso)
                            openCreate(cell.iso)
                          }}
                          aria-label={`Add task on ${cell.iso}`}
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <div className={styles.weekList}>
                        {dayProjects.length === 0 ? (
                          <p className={styles.weekEmpty}>—</p>
                        ) : (
                          dayProjects.map((proj) => (
                            <div key={proj.key} className={styles.weekCard}>
                              <span className={styles.weekCardTitle}>{proj.name}</span>
                              <span className={styles.weekCardTime}>
                                {[
                                  proj.isStartToday ? 'Start' : '',
                                  proj.isDueToday ? 'Due' : '',
                                  proj.tasks.length
                                    ? `${proj.tasks.length} ${proj.tasks.length === 1 ? 'task' : 'tasks'}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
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

          <aside className={styles.agendaCard}>
            {activeProjectGroup ? (
              <>
                <div className={styles.agendaHead}>
                  <div className={styles.drillHead}>
                    <button
                      type="button"
                      className={styles.drillBackBtn}
                      onClick={() => setSelectedProjectKey(null)}
                      aria-label="Back to projects"
                      title="Back to projects"
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <h3 className={styles.agendaTitle}>{activeProjectGroup.name}</h3>
                  </div>
                  <span className={styles.headDate}>{selectedDayLabel}</span>
                </div>

                {activeProjectGroup.tasks.length === 0 ? (
                  <div className={styles.agendaEmpty}>
                    <p className={styles.agendaEmptyTitle}>
                      {activeProjectGroup.isDueToday
                        ? 'Project deadline'
                        : activeProjectGroup.isStartToday
                          ? 'Project start date'
                          : 'No tasks on this day'}
                    </p>
                  </div>
                ) : (
                  <ul className={styles.agendaList}>
                    {activeProjectGroup.tasks.map((ev) => (
                      <li key={ev.id} className={styles.agendaItem}>
                        <div className={styles.agendaItemTop}>
                          <div className={styles.agendaItemLead}>
                            {ev.status === 'dropped' ? (
                              <span className={styles.droppedDotWrap} aria-hidden="true">
                                <span className={styles.droppedDot} />
                              </span>
                            ) : (
                              <button
                                type="button"
                                className={`${styles.checkBtn} ${ev.done ? styles.checkBtnDone : ''}`}
                                onClick={() => handleToggleDone(ev)}
                                aria-label={`Toggle ${ev.title}`}
                              >
                                {ev.done && <Check size={10} strokeWidth={3} />}
                              </button>
                            )}
                            <span
                              className={`${styles.agendaItemTitle} ${
                                ev.done || ev.status === 'dropped' ? styles.strike : ''
                              }`}
                            >
                              {ev.title}
                            </span>
                          </div>

                          <div className={styles.agendaItemActions}>
                            <button
                              type="button"
                              className={styles.iconBtn}
                              onClick={() => openEdit(ev)}
                              aria-label={`Edit ${ev.title}`}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                              onClick={() => setConfirmDelete(ev)}
                              aria-label={`Delete ${ev.title}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        <div className={styles.agendaSubRow}>
                          <span className={styles.agendaAssignee}>
                            {ev.assignees?.length > 0 && (
                              <Avatar
                                name={ev.assignees[0].name}
                                src={ev.assignees[0].photoURL}
                                size="sm"
                                viewable={false}
                                className={styles.miniAvatar}
                              />
                            )}
                            <span
                              className={
                                ev.assigneeNames?.length || ev.assignee
                                  ? styles.assigneeName
                                  : styles.unassignedText
                              }
                            >
                              {ev.assigneeNames?.length
                                ? ev.assigneeNames.join(', ')
                                : ev.assignee?.name || ev.assigneeName || 'Unassigned'}
                            </span>
                          </span>
                          <span className={styles.subDot}>·</span>
                          <span className={`${styles.statusText} ${styles[statusClassKey(ev.status)]}`}>
                            {STATUS_LABEL[ev.status] || 'To do'}
                          </span>
                          {ev.time && (
                            <>
                              <span className={styles.subDot}>·</span>
                              <span className={styles.metaChip}>
                                <Clock size={10} />
                                {formatTime12h(ev.time)}
                              </span>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <div className={styles.agendaHead}>
                  <h3 className={styles.agendaTitle}>{selectedDayLabel}</h3>
                  <span className={styles.headDate}>
                    {selectedDayProjects.length}{' '}
                    {selectedDayProjects.length === 1 ? 'project' : 'projects'}
                  </span>
                </div>

                {selectedDayProjects.length === 0 ? (
                  <div className={styles.agendaEmpty}>
                    <CalendarDays size={20} className={styles.agendaEmptyIcon} />
                    <p className={styles.agendaEmptyTitle}>No projects scheduled</p>
                  </div>
                ) : (
                  <ul className={styles.projectList}>
                    {selectedDayProjects.map((proj) => (
                      <li key={proj.key}>
                        <button
                          type="button"
                          className={styles.projectCardBtn}
                          onClick={() => setSelectedProjectKey(proj.key)}
                        >
                          <span
                            className={`${styles.chipDot} ${proj.isDueToday
                              ? styles.chipDotDue
                              : proj.isStartToday
                                ? styles.chipDotStart
                                : ''
                              }`}
                            aria-hidden="true"
                          />
                          <span className={styles.projectCardName}>{proj.name}</span>
                          <span className={styles.projectCardSub}>
                            {[
                              proj.isStartToday ? 'Start' : '',
                              proj.isDueToday ? 'Due' : '',
                              proj.tasks.length
                                ? `${proj.tasks.length} ${proj.tasks.length === 1 ? 'task' : 'tasks'}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <ChevronRight size={14} className={styles.projectArrow} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingId ? 'Edit item' : 'Add to calendar'}
        width={450}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="planner-form" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Schedule'}
            </Button>
          </>
        }
      >
        <form id="planner-form" onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <FormField label="Type" htmlFor="plan-kind">
            <SelectInput
              id="plan-kind"
              name="kind"
              value={form.kind}
              onChange={handleField}
              options={KIND_OPTIONS}
              disabled={saving}
            />
          </FormField>

          <FormField label="Title" htmlFor="plan-title" required>
            <TextInput
              id="plan-title"
              name="title"
              placeholder={form.kind === 'event' ? 'e.g. Weekly sprint review' : 'e.g. Design homepage hero'}
              value={form.title}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <FormField label="Date" htmlFor="plan-date" required>
            <TextInput
              id="plan-date"
              name="dueDate"
              type="date"
              value={form.dueDate}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Start time" htmlFor="plan-start">
              <TextInput
                id="plan-start"
                name="dueTime"
                type="time"
                placeholder="Optional"
                value={form.dueTime}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>

            <FormField label="End time" htmlFor="plan-end">
              <TextInput
                id="plan-end"
                name="endTime"
                type="time"
                placeholder="Optional"
                value={form.endTime}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Project" htmlFor="plan-project">
              <SelectInput
                id="plan-project"
                name="projectId"
                value={form.projectId}
                onChange={handleField}
                options={projectOptions}
                disabled={saving}
              />
            </FormField>

            <FormField label="Assigned to" htmlFor="plan-assignee">
              <MultiSelectInput
                id="plan-assignee"
                name="assigneeIds"
                value={form.assigneeIds}
                onChange={handleField}
                options={assigneeOptions}
                placeholder="Unassigned"
                searchPlaceholder="Search employee…"
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Notes" htmlFor="plan-notes">
            <TextareaInput
              id="plan-notes"
              name="notes"
              rows={2}
              placeholder="Details or handover notes…"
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
        title="Delete item"
        message={`Remove "${confirmDelete?.title}" from the calendar?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default PlannerPage
