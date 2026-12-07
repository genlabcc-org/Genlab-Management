import { useCallback, useMemo, useState } from 'react'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  UserPlus,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useProjects } from '../../hooks/useCollections.js'
import { claimTask, unassignTask, updateTask } from '../../services/db/tasksService.js'
import { formatTime12h, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import styles from './EmployeeTasksCalendarPage.module.css'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'dropped', label: 'Dropped' },
]

const STATUS_LABEL = {
  todo: 'To do',
  'in-progress': 'In progress',
  done: 'Done',
  dropped: 'Dropped',
}

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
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
  const { items: allItems, loading: tasksLoading, error: tasksError } = useAllTasks()

  const today = toISODate()
  const nowDate = useMemo(() => parseIso(today), [today])

  const [viewMode, setViewMode] = useState('month') // 'month' | 'week'
  const [taskScope, setTaskScope] = useState('all') // 'all' | 'mine' | 'unassigned'
  const [cursor, setCursor] = useState(() => ({ year: nowDate.getFullYear(), month: nowDate.getMonth() }))
  const [selectedDate, setSelectedDate] = useState(today)
  const [startingId, setStartingId] = useState('')
  const [unassigningId, setUnassigningId] = useState('')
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

  const teamTasks = useMemo(() => {
    const myNameKey = String(me?.name || '').trim().toLowerCase()
    return allItems
      .filter((item) => {
        const assigneeNameKey = String(item.assigneeName || '').trim().toLowerCase()
        const unassigned = !item.assigneeId && !assigneeNameKey
        if (unassigned) return true
        if (item.assigneeId && teamMemberIds.has(item.assigneeId)) return true
        if (!item.assigneeId && assigneeNameKey && teamMemberNames.has(assigneeNameKey)) return true
        if (myTeamKey) {
          const itemTeam = String(item.department || item.team || '').trim().toLowerCase()
          if (itemTeam && itemTeam === myTeamKey) return true
        }
        return false
      })
      .map((item) => {
        const status = item.status || (item.done ? 'done' : 'todo')
        const assigneeNameKey = String(item.assigneeName || '').trim().toLowerCase()
        const isUnassigned = !item.assigneeId && !assigneeNameKey
        const assignee =
          (item.assigneeId && employeeById[item.assigneeId]) ||
          (assigneeNameKey && employeeByName[assigneeNameKey]) ||
          null
        const isMine = Boolean(
          (me?.id && item.assigneeId === me.id) ||
            (myNameKey && !item.assigneeId && assigneeNameKey === myNameKey),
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
          assignee,
          assigneeName: assignee?.name || item.assigneeName || '',
          isMine,
          isUnassigned,
          notes: item.notes || '',
        }
      })
  }, [
    allItems,
    employeeById,
    employeeByName,
    me?.id,
    me?.name,
    myTeamKey,
    projectById,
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

  const handleToggleDone = async (task) => {
    if (!task.isMine) return
    const nextDone = !task.done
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
    if (!task.isMine) return
    try {
      await updateTask(task.id, {
        status: nextStatus,
        done: nextStatus === 'done',
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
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
    if (!task.isMine || unassigningId) return
    setUnassigningId(task.id)
    try {
      await unassignTask(task.id, me?.name || '')
      setToast(`Moved "${task.title}" to Unassigned.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setUnassigningId('')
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
    if (task.status === 'in-progress') return styles.dotProgress
    return styles.dotTodo
  }

  return (
    <div className={styles.page}>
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
                        className={`${styles.dayCell} ${!cell.inMonth ? styles.dayOutside : ''} ${
                          isSelected ? styles.daySelected : ''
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
                              className={`${styles.chip} ${
                                t.done || t.status === 'dropped' ? styles.chipDone : ''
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
                              className={`${styles.weekCard} ${
                                t.done || t.status === 'dropped' ? styles.chipDone : ''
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
                  {selectedDayTasks.map((t) => (
                    <li key={t.id} className={styles.agendaItem}>
                      <div className={styles.agendaItemTop}>
                        <div className={styles.agendaItemLead}>
                          {t.isMine ? (
                            <button
                              type="button"
                              className={`${styles.checkBtn} ${t.done ? styles.checkBtnDone : ''}`}
                              onClick={() => handleToggleDone(t)}
                              aria-label={t.done ? `Mark "${t.title}" incomplete` : `Complete "${t.title}"`}
                            >
                              {t.done && <Check size={10} strokeWidth={3} />}
                            </button>
                          ) : (
                            <span className={styles.staticDotWrap} aria-hidden="true">
                              <span className={`${styles.chipDot} ${dotClassFor(t)}`} />
                            </span>
                          )}
                          <span
                            className={`${styles.agendaItemTitle} ${
                              t.done || t.status === 'dropped' ? styles.strike : ''
                            }`}
                          >
                            {t.title}
                          </span>
                        </div>
                        {t.isMine ? (
                          <SelectInput
                            aria-label={`Status for ${t.title}`}
                            value={t.status}
                            options={STATUS_OPTIONS}
                            onChange={(e) => handleStatusChange(t, e.target.value)}
                            className={`${styles.statusSelect} ${styles[statusClassKey(t.status)]}`}
                          />
                        ) : t.isUnassigned && me?.id && t.status !== 'done' && t.status !== 'dropped' ? (
                          <button
                            type="button"
                            className={styles.startBtn}
                            onClick={() => handleStartTask(t)}
                            disabled={startingId === t.id}
                          >
                            <UserPlus size={11} />
                            {startingId === t.id ? 'Assigning…' : 'Assign to myself'}
                          </button>
                        ) : (
                          <span
                            className={`${styles.readOnlyStatus} ${styles[statusClassKey(t.status)]}`}
                          >
                            {STATUS_LABEL[t.status] || 'To do'}
                          </span>
                        )}
                      </div>

                      <div className={styles.agendaSubRow}>
                        {t.assigneeName ? (
                          <span className={styles.assigneeChip}>
                            <span className={styles.miniAvatarWrap}>
                              <Avatar
                                name={t.assigneeName}
                                src={t.assignee?.photoURL}
                                size="sm"
                                viewable={false}
                              />
                            </span>
                            <span className={styles.assigneeName}>
                              {t.assigneeName}
                              {t.isMine ? ' (You)' : ''}
                            </span>
                          </span>
                        ) : (
                          <span className={styles.unassignedText}>Unassigned</span>
                        )}
                        {t.projectName && (
                          <span className={styles.metaChip}>
                            <FolderKanban size={11} />
                            {t.projectName}
                          </span>
                        )}
                        {t.time && (
                          <span className={styles.metaChip}>
                            <Clock size={11} />
                            {formatTime12h(t.time)}
                            {t.endTime ? ` – ${formatTime12h(t.endTime)}` : ''}
                          </span>
                        )}
                        {t.isMine && (
                          <button
                            type="button"
                            className={styles.unassignBtn}
                            onClick={() => handleUnassignTask(t)}
                            disabled={unassigningId === t.id}
                          >
                            {unassigningId === t.id ? 'Unassigning…' : 'Unassign'}
                          </button>
                        )}
                      </div>

                      {t.notes && <p className={styles.agendaNotes}>{t.notes}</p>}
                    </li>
                  ))}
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
                  {visibleUnscheduledTasks.map((t) => (
                    <li key={t.id} className={styles.agendaItem}>
                      <div className={styles.agendaItemTop}>
                        <div className={styles.agendaItemLead}>
                          {t.isMine ? (
                            <button
                              type="button"
                              className={`${styles.checkBtn} ${t.done ? styles.checkBtnDone : ''}`}
                              onClick={() => handleToggleDone(t)}
                              aria-label={`Complete "${t.title}"`}
                            >
                              {t.done && <Check size={10} strokeWidth={3} />}
                            </button>
                          ) : (
                            <span className={styles.staticDotWrap} aria-hidden="true">
                              <span className={`${styles.chipDot} ${dotClassFor(t)}`} />
                            </span>
                          )}
                          <span className={styles.agendaItemTitle}>{t.title}</span>
                        </div>
                        {t.isUnassigned && me?.id && t.status !== 'done' && t.status !== 'dropped' ? (
                          <button
                            type="button"
                            className={styles.startBtn}
                            onClick={() => handleStartTask(t)}
                            disabled={startingId === t.id}
                          >
                            <UserPlus size={11} />
                            {startingId === t.id ? 'Assigning…' : 'Assign to myself'}
                          </button>
                        ) : (
                          !t.isMine && (
                            <span
                              className={`${styles.readOnlyStatus} ${styles[statusClassKey(t.status)]}`}
                            >
                              {STATUS_LABEL[t.status] || 'To do'}
                            </span>
                          )
                        )}
                      </div>
                      <div className={styles.agendaSubRow}>
                        {t.assigneeName ? (
                          <span className={styles.assigneeChip}>
                            <span className={styles.miniAvatarWrap}>
                              <Avatar
                                name={t.assigneeName}
                                src={t.assignee?.photoURL}
                                size="sm"
                                viewable={false}
                              />
                            </span>
                            <span className={styles.assigneeName}>
                              {t.assigneeName}
                              {t.isMine ? ' (You)' : ''}
                            </span>
                          </span>
                        ) : (
                          <span className={styles.unassignedText}>Unassigned</span>
                        )}
                        {t.projectName && (
                          <span className={styles.metaChip}>
                            <FolderKanban size={11} />
                            {t.projectName}
                          </span>
                        )}
                        {t.isMine && (
                          <button
                            type="button"
                            className={styles.unassignBtn}
                            onClick={() => handleUnassignTask(t)}
                            disabled={unassigningId === t.id}
                          >
                            {unassigningId === t.id ? 'Unassigning…' : 'Unassign'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeTasksCalendarPage
