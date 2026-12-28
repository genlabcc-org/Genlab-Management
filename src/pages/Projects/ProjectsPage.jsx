import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useClients, useProjects } from '../../hooks/useCollections.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { createProject, deleteProject, updateProject } from '../../services/db/projectsService.js'
import { createTask, deleteTask, updateTask } from '../../services/db/tasksService.js'
import { formatDate, timestampToISODate, toISODate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  buildTaskAssigneePayload,
  buildTaskAssignmentNotificationPatch,
  isTaskAssignedToEmployee,
  isTaskCreatedByEmployee,
  resolveEntityOrg,
  resolveProjectOrgInfo,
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
  MultiSelectInput,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import TaskDetailModal from '../../components/common/TaskDetailModal/TaskDetailModal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TaskPhoneList from '../../components/tasks/TaskPhoneList/TaskPhoneList.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import heading from '../../styles/headingFilter.module.css'
import phone from '../../styles/phoneList.module.css'
import styles from './ProjectsPage.module.css'

const STATUS_OPTIONS = [
  { value: 'Planning', label: 'Planning', tone: 'info' },
  { value: 'Active', label: 'Active', tone: 'success' },
  { value: 'On hold', label: 'On hold', tone: 'warning' },
  { value: 'Completed', label: 'Completed', tone: 'purple' },
  { value: 'Dropped', label: 'Dropped', tone: 'danger' },
]
const STATUS_FILTER_OPTIONS = [
  { value: 'All', label: 'All statuses' },
  ...STATUS_OPTIONS,
]
const PRIORITY_OPTIONS = [
  { value: 'High', label: 'High', tone: 'danger' },
  { value: 'Medium', label: 'Medium', tone: 'warning' },
  { value: 'Low', label: 'Low', tone: 'info' },
]
const PRIORITY_FILTER_OPTIONS = [
  { value: 'all', label: 'All priorities' },
  ...PRIORITY_OPTIONS,
]

const TASK_STATUS_OPTIONS = [
  { value: 'todo', label: 'To do', tone: 'info' },
  { value: 'in-progress', label: 'In progress', tone: 'warning' },
  { value: 'on-hold', label: 'On hold', tone: 'purple' },
  { value: 'done', label: 'Completed', tone: 'success' },
  { value: 'dropped', label: 'Dropped', tone: 'danger' },
]

const TASK_STATUS_LABEL = {
  todo: 'To do',
  'in-progress': 'In progress',
  'on-hold': 'On hold',
  done: 'Completed',
  dropped: 'Dropped',
}

const TASK_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...TASK_STATUS_OPTIONS,
]

const taskStatusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const VALID_TASK_STATUSES = new Set(['todo', 'in-progress', 'on-hold', 'done', 'dropped'])

const resolveTaskStatus = (task) => {
  const raw = String(task?.status || '').trim().toLowerCase()
  if (VALID_TASK_STATUSES.has(raw)) return raw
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

const emptyTaskForm = () => ({
  title: '',
  assigneeIds: [],
  status: 'todo',
  priority: 'Medium',
  dueDate: '',
  dueTime: '',
  notes: '',
  dropNote: '',
})

const statusTone = (status) => {
  if (status === 'Active') return 'success'
  if (status === 'Planning') return 'info'
  if (status === 'On hold') return 'warning'
  if (status === 'Dropped') return 'danger'
  if (status === 'Completed') return 'purple'
  return 'neutral'
}

const priorityTone = (priority) => {
  if (priority === 'High') return 'danger'
  if (priority === 'Medium') return 'warning'
  return 'neutral'
}

const emptyForm = () => ({
  name: '',
  client: '',
  status: 'Active',
  priority: 'Medium',
  leadId: '',
  memberIds: [],
  startDate: '',
  dueDate: '',
  progress: '0',
  description: '',
  dropNote: '',
})

function resolveProjectMemberIds(project) {
  const set = new Set()
  if (Array.isArray(project?.memberIds)) {
    project.memberIds.forEach((id) => {
      if (id) set.add(id)
    })
  }
  if (project?.leadId) set.add(project.leadId)
  return [...set]
}

function PeoplePicker({ employees, selectedIds, onChange, disabled = false }) {
  const [search, setSearch] = useState('')
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return employees
      .filter((e) => {
        if (!q) return true
        return [e.name, e.department, e.role, e.code].some((v) =>
          String(v || '').toLowerCase().includes(q),
        )
      })
      .sort((a, b) => {
        const aSel = selectedSet.has(a.id)
        const bSel = selectedSet.has(b.id)
        if (aSel !== bSel) return aSel ? -1 : 1
        return String(a.name || '').localeCompare(String(b.name || ''))
      })
  }, [employees, search, selectedSet])

  const toggle = (id) => {
    if (disabled) return
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className={styles.peoplePicker}>
      <div className={styles.pickerSearchWrap}>
        <Search size={14} className={styles.pickerSearchIcon} />
        <input
          type="text"
          className={styles.pickerSearch}
          placeholder="Search by name or team…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          disabled={disabled}
          autoFocus
        />
        {selectedIds.length > 0 && (
          <button
            type="button"
            className={styles.pickerClear}
            onClick={() => onChange([])}
            disabled={disabled}
          >
            Clear ({selectedIds.length})
          </button>
        )}
      </div>

      <div className={styles.pickerList} role="listbox" aria-multiselectable="true">
        {filteredEmployees.length === 0 ? (
          <p className={styles.pickerEmpty}>No matching team members</p>
        ) : (
          filteredEmployees.map((emp) => {
            const checked = selectedSet.has(emp.id)
            return (
              <button
                key={emp.id}
                type="button"
                role="option"
                aria-selected={checked}
                className={`${styles.pickerRow} ${checked ? styles.pickerRowActive : ''}`}
                onClick={() => toggle(emp.id)}
                disabled={disabled}
              >
                <span className={styles.pickerAvatarWrap}>
                  <Avatar name={emp.name} src={emp.photoURL} size="sm" viewable={false} />
                </span>
                <span className={styles.pickerInfo}>
                  <span className={styles.pickerName}>{emp.name}</span>
                  {(emp.department || emp.role) && (
                    <span className={styles.pickerSub}>
                      {[emp.department, emp.role].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <span className={`${styles.pickerCheck} ${checked ? styles.pickerCheckActive : ''}`}>
                  {checked && <Check size={11} strokeWidth={3} />}
                </span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

function PeopleMultiSelect({ employees, selectedIds, onChange, disabled = false }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [menuPos, setMenuPos] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedEmployees = useMemo(
    () => selectedIds.map((id) => employees.find((e) => e.id === id)).filter(Boolean),
    [employees, selectedIds],
  )

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return employees
      .filter((e) => {
        if (!q) return true
        return [e.name, e.department, e.role, e.code].some((v) =>
          String(v || '').toLowerCase().includes(q),
        )
      })
      .sort((a, b) => {
        const aSel = selectedSet.has(a.id)
        const bSel = selectedSet.has(b.id)
        if (aSel !== bSel) return aSel ? -1 : 1
        return String(a.name || '').localeCompare(String(b.name || ''))
      })
  }, [employees, search, selectedSet])

  useEffect(() => {
    if (!open) return undefined
    const updatePosition = () => {
      const el = triggerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const menuHeight = 250
      const spaceBelow = window.innerHeight - rect.bottom
      const openUp = spaceBelow < menuHeight && rect.top > spaceBelow
      setMenuPos({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
        width: rect.width,
        top: openUp ? Math.max(8, rect.top - menuHeight - 6) : rect.bottom + 6,
      })
    }
    updatePosition()

    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = (id) => {
    if (disabled) return
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className={styles.multiSelectWrap}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.multiTrigger} ${open ? styles.multiTriggerOpen : ''}`}
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
      >
        {selectedEmployees.length === 0 ? (
          <span className={styles.multiPlaceholder}>Select team members</span>
        ) : (
          <span className={styles.multiChips}>
            {selectedEmployees.slice(0, 3).map((emp) => (
              <span key={emp.id} className={styles.personChip}>
                <span className={styles.personChipName}>{emp.name}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className={styles.personChipRemove}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(emp.id)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      toggle(emp.id)
                    }
                  }}
                  aria-label={`Remove ${emp.name}`}
                >
                  <X size={10} />
                </span>
              </span>
            ))}
            {selectedEmployees.length > 3 && (
              <span className={styles.multiMore}>+{selectedEmployees.length - 3}</span>
            )}
          </span>
        )}
        <ChevronDown
          size={15}
          className={`${styles.multiChevron} ${open ? styles.multiChevronOpen : ''}`}
        />
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            className={styles.multiMenu}
            style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
          >
            <div className={styles.multiSearchRow}>
              <Search size={13} className={styles.pickerSearchIcon} />
              <input
                type="text"
                className={styles.pickerSearch}
                placeholder="Search people…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  className={styles.pickerClear}
                  onClick={() => onChange([])}
                >
                  Clear
                </button>
              )}
            </div>
            <div className={styles.multiList} role="listbox" aria-multiselectable="true">
              {filteredEmployees.length === 0 ? (
                <p className={styles.pickerEmpty}>No matching team members</p>
              ) : (
                filteredEmployees.map((emp) => {
                  const checked = selectedSet.has(emp.id)
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      role="option"
                      aria-selected={checked}
                      className={`${styles.pickerRow} ${checked ? styles.pickerRowActive : ''}`}
                      onClick={() => toggle(emp.id)}
                    >
                      <span className={styles.pickerAvatarWrap}>
                        <Avatar name={emp.name} src={emp.photoURL} size="sm" viewable={false} />
                      </span>
                      <span className={styles.pickerInfo}>
                        <span className={styles.pickerName}>{emp.name}</span>
                        {emp.department && <span className={styles.pickerSub}>{emp.department}</span>}
                      </span>
                      <span
                        className={`${styles.pickerCheck} ${checked ? styles.pickerCheckActive : ''}`}
                      >
                        {checked && <Check size={11} strokeWidth={3} />}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

const INTERNAL_CLIENT_KEY = '__internal__'

function ProjectsPage() {
  const { id: routeProjectId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { organizations } = useOrganizations()
  const { projects, loading, error } = useProjects()
  const { clients } = useClients()
  const { tasks } = useAllTasks()

  const selectedClientParam = String(searchParams.get('client') || '').trim()
  const selectedClientKey = selectedClientParam ? selectedClientParam.toLowerCase() : ''

  const [statusFilter, setStatusFilter] = useState('All')
  const [orgFilter, setOrgFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [viewMode, setViewMode] = useState(() => {
    try {
      return window.localStorage.getItem('projects:viewMode') === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const handleViewMode = useCallback((mode) => {
    setViewMode(mode)
    try {
      window.localStorage.setItem('projects:viewMode', mode)
    } catch {
      // Ignore storage errors
    }
  }, [])
  const [query, setQuery] = useState('')
  const [taskStatusFilter, setTaskStatusFilter] = useState('all')
  const [taskQuery, setTaskQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [taskModalOpen, setTaskModalOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState('')
  const [detailTaskId, setDetailTaskId] = useOpenedId('task')
  const [taskForm, setTaskForm] = useState(emptyTaskForm)
  const [taskFormError, setTaskFormError] = useState('')
  const [taskSaving, setTaskSaving] = useState(false)
  const [dropPrompt, setDropPrompt] = useState(null)
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(null)
  const [assignModalProject, setAssignModalProject] = useState(null)
  const [assignIds, setAssignIds] = useState([])
  const [assignSaving, setAssignSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])
  const today = toISODate()

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) => String(e.email || '').trim().toLowerCase() === email)
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    return nameKey
      ? employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
      : null
  }, [employees, user?.email, user?.name])

  const projectsBasePath = isEmployeeRole ? '/employee-dashboard/projects' : '/projects'

  const visibleProjects = useMemo(() => {
    if (!isEmployeeRole) return projects
    const myId = me?.id || ''
    const myNameKey = String(me?.name || user?.name || '').trim().toLowerCase()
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
  }, [projects, isEmployeeRole, me?.id, me?.name, user?.name])

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status !== 'Inactive')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [employees],
  )

  const leadOptions = useMemo(() => {
    const list = [
      { value: '', label: 'Unassigned' },
      ...activeEmployees.map((e) => ({
        value: e.id,
        label: e.name,
        sublabel: [e.code, e.department].filter(Boolean).join(' · '),
        avatar: e.photoURL || '',
        avatarName: e.name,
      })),
    ]
    const extraIds = [form.leadId, ...(taskForm.assigneeIds || [])].filter(Boolean)
    extraIds.forEach((id) => {
      if (list.some((o) => o.value === id)) return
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
  }, [activeEmployees, employeeById, form.leadId, taskForm.assigneeIds])

  const clientOptions = useMemo(() => {
    const names = new Set()
    clients.forEach((c) => {
      const label = c.displayName || c.company || c.name
      if (label) names.add(label)
    })
    if (form.client && form.client.trim()) names.add(form.client.trim())
    return [
      { value: '', label: 'Internal / No client' },
      ...[...names].sort().map((label) => ({ value: label, label })),
    ]
  }, [clients, form.client])

  const organizationById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const clientByName = useMemo(() => {
    const map = {}
    clients.forEach((c) => {
      const label = String(c.displayName || c.company || c.name || '').trim().toLowerCase()
      if (label) map[label] = c
    })
    return map
  }, [clients])

  const organizationFilterOptions = useMemo(() => {
    const opts = [{ value: 'all', label: 'All' }]
    const seen = new Set()
    organizations.forEach((org) => {
      opts.push({ value: org.id, label: org.name })
      if (org.name) seen.add(String(org.name).trim().toLowerCase())
    })
    employees.forEach((emp) => {
      const name = String(emp.organization || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      opts.push({ value: `name:${key}`, label: name })
    })
    return opts
  }, [organizations, employees])

  const recordMatchesOrg = useCallback(
    (record, orgVal) => {
      if (orgVal === 'all') return true
      if (!record) return false
      if (orgVal.startsWith('name:')) {
        return String(record.organization || '').trim().toLowerCase() === orgVal.slice(5)
      }
      if (record.organizationId && record.organizationId === orgVal) return true
      const orgName = String(organizationById[orgVal]?.name || '').trim().toLowerCase()
      return Boolean(orgName && String(record.organization || '').trim().toLowerCase() === orgName)
    },
    [organizationById],
  )

  const taskStatsByProject = useMemo(() => {
    const map = new Map()
    tasks.forEach((t) => {
      if (!t.projectId || t.kind === 'event') return
      const status = resolveTaskStatus(t)
      if (status === 'dropped') return
      const cur = map.get(t.projectId) || { total: 0, done: 0 }
      cur.total += 1
      if (t.done || status === 'done') cur.done += 1
      map.set(t.projectId, cur)
    })
    return map
  }, [tasks])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return visibleProjects.filter((p) => {
      const st = p.status || 'Active'
      if (statusFilter !== 'All' && st !== statusFilter) return false
      if (priorityFilter !== 'all' && (p.priority || 'Medium') !== priorityFilter) return false

      const memberIds = resolveProjectMemberIds(p)

      if (!isEmployeeRole && orgFilter !== 'all') {
        const clientRec = p.client ? clientByName[String(p.client).trim().toLowerCase()] : null
        const memberOrgMatch = memberIds.some((id) => recordMatchesOrg(employeeById[id], orgFilter))
        const clientOrgMatch = recordMatchesOrg(clientRec, orgFilter)
        if (!memberOrgMatch && !clientOrgMatch) return false
      }

      if (!q) return true
      const lead = p.leadId ? employeeById[p.leadId] : null
      const memberNames = memberIds
        .map((id) => employeeById[id]?.name)
        .filter(Boolean)
      return [p.name, p.client || 'Internal', p.description, lead?.name, ...memberNames, st].some(
        (v) => String(v || '').toLowerCase().includes(q),
      )
    })
  }, [
    visibleProjects,
    isEmployeeRole,
    statusFilter,
    orgFilter,
    priorityFilter,
    query,
    employeeById,
    clientByName,
    recordMatchesOrg,
  ])

  const clientGroups = useMemo(() => {
    const map = new Map()
    const ensureGroup = (key, displayName) => {
      let group = map.get(key)
      if (!group) {
        group = {
          key,
          name: displayName,
          isInternal: key === INTERNAL_CLIENT_KEY,
          projects: [],
          counts: { active: 0, planning: 0, onHold: 0, completed: 0, dropped: 0 },
          memberMap: new Map(),
          latestCreatedAt: 0,
        }
        map.set(key, group)
      }
      return group
    }

    const q = query.trim().toLowerCase()
    const includeEmptyClients =
      !isEmployeeRole && statusFilter === 'All' && priorityFilter === 'all'

    if (includeEmptyClients) {
      clients.forEach((c) => {
        const displayName = String(c.displayName || c.company || c.name || '').trim()
        if (!displayName) return
        if (orgFilter !== 'all' && !recordMatchesOrg(c, orgFilter)) return
        if (q && !displayName.toLowerCase().includes(q)) return
        ensureGroup(displayName.toLowerCase(), displayName)
      })
      if (orgFilter === 'all' && (!q || 'internal'.includes(q))) {
        ensureGroup(INTERNAL_CLIENT_KEY, 'Internal')
      }
    }

    filtered.forEach((project) => {
      const rawClient = String(project.client || '').trim()
      const key = rawClient ? rawClient.toLowerCase() : INTERNAL_CLIENT_KEY
      const matchedClient = rawClient ? clientByName[key] : null
      const displayName = rawClient
        ? matchedClient?.displayName || matchedClient?.company || matchedClient?.name || rawClient
        : 'Internal'

      const group = ensureGroup(key, displayName)
      group.projects.push(project)
      const st = project.status || 'Active'
      if (st === 'Active') group.counts.active += 1
      else if (st === 'Planning') group.counts.planning += 1
      else if (st === 'On hold') group.counts.onHold += 1
      else if (st === 'Completed') group.counts.completed += 1
      else if (st === 'Dropped') group.counts.dropped += 1

      resolveProjectMemberIds(project).forEach((id) => {
        const emp = employeeById[id]
        if (emp && !group.memberMap.has(emp.id)) group.memberMap.set(emp.id, emp)
      })

      const created = Number(project.createdAt || 0)
      if (created > group.latestCreatedAt) group.latestCreatedAt = created
    })

    return [...map.values()]
      .map((g) => {
        const hasProjects = g.projects.length > 0
        const allClosed =
          hasProjects &&
          g.projects.every((p) => p.status === 'Completed' || p.status === 'Dropped')
        const tier = allClosed ? 2 : hasProjects ? 0 : 1
        return {
          ...g,
          members: [...g.memberMap.values()],
          allClosed,
          tier,
        }
      })
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier
        if (a.isInternal !== b.isInternal) return a.isInternal ? 1 : -1
        return (b.latestCreatedAt || 0) - (a.latestCreatedAt || 0) || a.name.localeCompare(b.name)
      })
  }, [
    filtered,
    clients,
    clientByName,
    employeeById,
    isEmployeeRole,
    statusFilter,
    priorityFilter,
    orgFilter,
    query,
    recordMatchesOrg,
  ])

  const activeClientGroup = useMemo(
    () => (selectedClientKey ? clientGroups.find((g) => g.key === selectedClientKey) || null : null),
    [selectedClientKey, clientGroups],
  )

  const activeClientLabel =
    activeClientGroup?.name ||
    (selectedClientKey === INTERNAL_CLIENT_KEY ? 'Internal' : selectedClientParam)

  const displayedProjects = activeClientGroup ? activeClientGroup.projects : []

  const openClientGroup = (group) => {
    setSearchParams({ client: group.isInternal ? INTERNAL_CLIENT_KEY : group.name })
  }

  const closeClientGroup = () => {
    setSearchParams({})
  }

  const hasExtraFilters =
    statusFilter !== 'All' || orgFilter !== 'all' || priorityFilter !== 'all'

  const clearFilters = () => {
    setStatusFilter('All')
    setOrgFilter('all')
    setPriorityFilter('all')
  }

  const openCreate = () => {
    setEditingId('')
    setForm({
      ...emptyForm(),
      client:
        selectedClientKey && selectedClientKey !== INTERNAL_CLIENT_KEY ? activeClientLabel : '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (project) => {
    setEditingId(project.id)
    setForm({
      name: project.name || '',
      client: project.client || '',
      status: project.status || 'Active',
      priority: project.priority || 'Medium',
      leadId: project.leadId || '',
      memberIds: resolveProjectMemberIds(project),
      startDate: project.startDate || '',
      dueDate: project.dueDate || '',
      progress: String(project.progress ?? 0),
      description: project.description || '',
      dropNote: project.dropNote || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const openAssignModal = (project) => {
    setAssignModalProject(project)
    setAssignIds(resolveProjectMemberIds(project))
  }

  const handleSaveAssign = async () => {
    if (!assignModalProject) return
    const uniqueIds = [...new Set(assignIds.filter(Boolean))]
    const memberNames = uniqueIds.map((id) => employeeById[id]?.name).filter(Boolean)
    const nextLeadId =
      assignModalProject.leadId && uniqueIds.includes(assignModalProject.leadId)
        ? assignModalProject.leadId
        : ''
    const nextLead = nextLeadId ? employeeById[nextLeadId] : null

    setAssignSaving(true)
    try {
      await updateProject(assignModalProject.id, {
        memberIds: uniqueIds,
        memberNames,
        leadId: nextLeadId,
        leadName: nextLead?.name || '',
      })
      setToast(
        uniqueIds.length
          ? `Assigned ${uniqueIds.length} ${uniqueIds.length === 1 ? 'person' : 'people'} to "${assignModalProject.name}".`
          : `Cleared assignees on "${assignModalProject.name}".`,
      )
      setAssignModalProject(null)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setAssignSaving(false)
    }
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => {
      if (name === 'leadId' && value && !prev.memberIds.includes(value)) {
        return { ...prev, leadId: value, memberIds: [...prev.memberIds, value] }
      }
      return { ...prev, [name]: value }
    })
    if (formError) setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanName = form.name.trim()
    if (!cleanName) {
      setFormError('Project name is required.')
      return
    }
    const cleanDropNote = form.dropNote.trim()
    if (form.status === 'Dropped' && !cleanDropNote) {
      setFormError('Please add a reason for dropping this project.')
      return
    }
    const lead = form.leadId ? employeeById[form.leadId] : null
    const memberIds = [...new Set([...(form.memberIds || []), ...(form.leadId ? [form.leadId] : [])])]
    const memberNames = memberIds.map((id) => employeeById[id]?.name).filter(Boolean)
    const progressNum = Math.max(0, Math.min(100, Number(form.progress) || 0))
    const payload = {
      name: cleanName,
      client: form.client.trim(),
      status: form.status,
      priority: form.priority,
      leadId: form.leadId || '',
      leadName: lead?.name || '',
      memberIds,
      memberNames,
      startDate: form.startDate || '',
      dueDate: form.dueDate || '',
      progress: form.status === 'Completed' ? 100 : progressNum,
      description: form.description.trim(),
      dropNote: form.status === 'Dropped' ? cleanDropNote : '',
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateProject(editingId, payload)
        setToast(`Updated project "${cleanName}".`)
      } else {
        await createProject(payload)
        setToast(`Created project "${cleanName}".`)
      }
      setModalOpen(false)
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const selectedProject = useMemo(
    () => (routeProjectId ? visibleProjects.find((p) => p.id === routeProjectId) || null : null),
    [visibleProjects, routeProjectId],
  )

  const selectedProjectTasks = useMemo(() => {
    if (!selectedProject) return []
    const projNameKey = String(selectedProject.name || '').trim().toLowerCase()
    const q = taskQuery.trim().toLowerCase()
    return tasks.filter((t) => {
      const matchesProject =
        t.projectId === selectedProject.id ||
        (!t.projectId &&
          projNameKey &&
          String(t.projectName || '').trim().toLowerCase() === projNameKey)
      if (!matchesProject) return false
      const st = resolveTaskStatus(t)
      if (taskStatusFilter !== 'all' && st !== taskStatusFilter) return false
      if (!q) return true
      const resolved = resolveTaskAssignees(t, employees)
      return [t.title, t.notes, t.dropNote, ...resolved.names, t.createdByName].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [selectedProject, tasks, employees, taskStatusFilter, taskQuery])

  const openProjectTasks = (project) => {
    setTaskStatusFilter('all')
    setTaskQuery('')
    navigate(`${projectsBasePath}/${project.id}`)
  }

  const openCreateTask = () => {
    setEditingTaskId('')
    setTaskForm({
      ...emptyTaskForm(),
      ...(isEmployeeRole && me?.id ? { assigneeIds: [me.id], dueDate: today } : {}),
    })
    setTaskFormError('')
    setTaskModalOpen(true)
  }

  const openEditTask = (task) => {
    const resolved = resolveTaskAssignees(task, employees)
    setEditingTaskId(task.id)
    setTaskForm({
      title: task.title || '',
      assigneeIds: resolved.ids,
      status: resolveTaskStatus(task),
      priority: normalizePriority(task.priority),
      dueDate: normalizeIsoDate(task.dueDate || task.date),
      dueTime: task.dueTime || task.time || '',
      notes: task.notes || task.description || '',
      dropNote: task.dropNote || '',
    })
    setTaskFormError('')
    setTaskModalOpen(true)
  }

  const handleTaskField = (e) => {
    const { name, value } = e.target
    setTaskForm((prev) => ({ ...prev, [name]: value }))
    if (taskFormError) setTaskFormError('')
  }

  const handleToggleTaskDone = async (task) => {
    if (resolveTaskStatus(task) === 'dropped') return
    if (isEmployeeRole && !isTaskAssignedToEmployee(task, me, employees)) return
    const nextDone = !(task.done || resolveTaskStatus(task) === 'done')
    const now = Date.now()
    try {
      await updateTask(task.id, {
        done: nextDone,
        status: nextDone ? 'done' : 'todo',
        ...(isEmployeeRole && me?.id
          ? { seenByAssignees: { ...(task.seenByAssignees || {}), [me.id]: now } }
          : {}),
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleTaskStatusChange = async (task, nextStatus) => {
    if (isEmployeeRole && !isTaskAssignedToEmployee(task, me, employees)) return
    if (nextStatus === 'dropped') {
      setDropPrompt({ task, note: task.dropNote || '', error: '', saving: false })
      return
    }
    const now = Date.now()
    try {
      await updateTask(task.id, {
        status: nextStatus,
        done: nextStatus === 'done',
        ...(isEmployeeRole && me?.id
          ? { seenByAssignees: { ...(task.seenByAssignees || {}), [me.id]: now } }
          : {}),
      })
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleProjectStatusChange = async (project, nextStatus) => {
    if (isEmployeeRole || !project) return
    const current = project.status || 'Active'
    if (nextStatus === current) return
    if (nextStatus === 'Dropped') {
      setDropPrompt({
        kind: 'project',
        project,
        note: project.dropNote || '',
        error: '',
        saving: false,
      })
      return
    }
    try {
      await updateProject(project.id, {
        status: nextStatus,
        dropNote: '',
        ...(nextStatus === 'Completed' ? { progress: 100 } : {}),
      })
      setToast(`Updated "${project.name}" status to ${nextStatus}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleProjectPriorityChange = async (project, nextPriority) => {
    if (isEmployeeRole || !project) return
    const current = project.priority || 'Medium'
    if (nextPriority === current) return
    try {
      await updateProject(project.id, { priority: nextPriority })
      setToast(`Updated "${project.name}" priority to ${nextPriority}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleConfirmTaskDrop = async (e) => {
    e.preventDefault()
    if (!dropPrompt) return
    const isProjectDrop = dropPrompt.kind === 'project'
    const cleanNote = dropPrompt.note.trim()
    if (!cleanNote) {
      setDropPrompt((prev) =>
        prev
          ? {
              ...prev,
              error: isProjectDrop
                ? 'Please add a reason for dropping this project.'
                : 'Please add a reason for dropping this task.',
            }
          : null,
      )
      return
    }
    setDropPrompt((prev) => (prev ? { ...prev, saving: true, error: '' } : null))
    try {
      if (isProjectDrop) {
        await updateProject(dropPrompt.project.id, {
          status: 'Dropped',
          dropNote: cleanNote,
        })
        setToast(`Marked "${dropPrompt.project.name}" as Dropped.`)
      } else {
        await updateTask(dropPrompt.task.id, {
          status: 'dropped',
          done: false,
          dropNote: cleanNote,
        })
        setToast(`Marked "${dropPrompt.task.title}" as Dropped.`)
      }
      setDropPrompt(null)
    } catch (err) {
      setDropPrompt((prev) => (prev ? { ...prev, saving: false, error: dbErrorMessage(err) } : null))
    }
  }

  const handleTaskSubmit = async (e) => {
    e.preventDefault()
    if (!selectedProject) return
    const cleanTitle = taskForm.title.trim()
    if (!cleanTitle) {
      setTaskFormError('Task title is required.')
      return
    }
    const cleanDropNote = taskForm.dropNote.trim()
    if (taskForm.status === 'dropped' && !cleanDropNote) {
      setTaskFormError('Please add a reason for dropping this task.')
      return
    }
    const myName = me?.name || user?.name || ''
    const effectiveAssigneeIds =
      isEmployeeRole && !editingTaskId ? (me?.id ? [me.id] : []) : taskForm.assigneeIds
    const assigneePayload = buildTaskAssigneePayload(effectiveAssigneeIds, employeeById)
    if (isEmployeeRole && !editingTaskId && !assigneePayload.assigneeName && myName) {
      assigneePayload.assigneeName = myName
      assigneePayload.assigneeNames = [myName]
    }
    const existingTask = editingTaskId ? tasks.find((t) => t.id === editingTaskId) : null
    const assignedByName =
      employees.find(
        (emp) =>
          user?.email &&
          String(emp.email || '').trim().toLowerCase() === String(user.email).trim().toLowerCase(),
      )?.name ||
      user?.name ||
      ''
    const notificationPatch = isEmployeeRole
      ? {}
      : buildTaskAssignmentNotificationPatch(
          existingTask,
          assigneePayload.assigneeIds,
          employees,
          assignedByName,
        )
    const projectOrg = resolveProjectOrgInfo(selectedProject, {
      clientsByName: clientByName,
      employeesById: employeeById,
      organizationsById: organizationById,
    })
    const myOrg = isEmployeeRole ? resolveEntityOrg(me, organizationById) : null
    const payload = {
      kind: 'task',
      title: cleanTitle,
      projectId: selectedProject.id,
      projectName: selectedProject.name,
      ...(projectOrg.primaryId || myOrg?.id
        ? { organizationId: projectOrg.primaryId || myOrg?.id }
        : {}),
      ...(projectOrg.primaryName || myOrg?.name
        ? { organization: projectOrg.primaryName || myOrg?.name }
        : {}),
      ...assigneePayload,
      ...notificationPatch,
      ...(isEmployeeRole && !editingTaskId
        ? { createdByName: myName, createdByRole: 'employee', createdByEmployeeId: me?.id || '' }
        : {}),
      status: taskForm.status,
      done: taskForm.status === 'done',
      priority: taskForm.priority,
      dueDate: taskForm.dueDate || '',
      date: taskForm.dueDate || '',
      dueTime: taskForm.dueTime || '',
      notes: taskForm.notes.trim(),
      dropNote: taskForm.status === 'dropped' ? cleanDropNote : '',
    }

    setTaskSaving(true)
    try {
      if (editingTaskId) {
        await updateTask(editingTaskId, payload)
        setToast(`Updated task "${cleanTitle}".`)
      } else {
        await createTask(payload)
        setToast(`Created task "${cleanTitle}".`)
      }
      setTaskModalOpen(false)
    } catch (err) {
      setTaskFormError(dbErrorMessage(err))
    } finally {
      setTaskSaving(false)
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

  const detailTask = useMemo(
    () => (detailTaskId ? tasks.find((t) => t.id === detailTaskId) || null : null),
    [tasks, detailTaskId],
  )
  const detailTaskAssignees = useMemo(
    () => (detailTask ? resolveTaskAssignees(detailTask, employees) : null),
    [detailTask, employees],
  )

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      const result = await deleteProject(confirmDelete.id)
      const count = result?.deletedTasksCount || 0
      if (routeProjectId === confirmDelete.id) navigate('/projects', { replace: true })
      setToast(
        count > 0
          ? `Deleted project "${confirmDelete.name}" and ${count} related ${count === 1 ? 'task' : 'tasks'}.`
          : `Deleted project "${confirmDelete.name}".`,
      )
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const selectedLead = selectedProject?.leadId ? employeeById[selectedProject.leadId] : null
  const selectedMembers = useMemo(
    () =>
      selectedProject
        ? resolveProjectMemberIds(selectedProject)
          .map((id) => employeeById[id])
          .filter(Boolean)
        : [],
    [selectedProject, employeeById],
  )
  const selectedStats = selectedProject ? taskStatsByProject.get(selectedProject.id) : null
  const selectedProgress = selectedStats?.total
    ? Math.round((selectedStats.done / selectedStats.total) * 100)
    : Number(selectedProject?.progress || 0)

  const clientsEmpty = (
    <EmptyState
      icon={FolderKanban}
      title={
        visibleProjects.length
          ? 'No matching projects'
          : isEmployeeRole
            ? 'No assigned projects yet'
            : 'No projects yet'
      }
      description={
        visibleProjects.length
          ? 'Try changing the status filter or search query.'
          : isEmployeeRole
            ? 'Projects assigned to you will appear here.'
            : 'Create your first project to organize work, deadlines, and team tasks.'
      }
      action={
        !isEmployeeRole && !visibleProjects.length ? (
          <Button icon={Plus} onClick={openCreate}>
            New project
          </Button>
        ) : undefined
      }
    />
  )
  const projectsEmpty = (
    <EmptyState
      icon={FolderKanban}
      title={
        hasExtraFilters || query.trim()
          ? `No matching projects for ${activeClientLabel}`
          : `No projects for ${activeClientLabel} yet`
      }
      description={
        hasExtraFilters || query.trim()
          ? 'Try clearing the filters or search query.'
          : isEmployeeRole
            ? 'Projects assigned to you under this client will appear here.'
            : `Create a project for ${activeClientLabel} to get started.`
      }
      action={
        !isEmployeeRole && !hasExtraFilters && !query.trim() ? (
          <Button size="sm" icon={Plus} onClick={openCreate}>
            New project
          </Button>
        ) : (
          <Button variant="soft" size="sm" onClick={closeClientGroup}>
            Back to all clients
          </Button>
        )
      }
    />
  )

  // Phones: one simple list, first of clients and then of the chosen client's projects.
  const phoneListCard = (
    <section className={styles.phoneCard}>
      <div className={styles.phoneHead}>
        <span>
          {selectedClientKey
            ? `Projects (${displayedProjects.length})`
            : `Clients (${clientGroups.length})`}
        </span>
        <SelectInput
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          options={PRIORITY_FILTER_OPTIONS}
          triggerLabel={priorityFilter === 'all' ? 'Priority' : undefined}
          className={`${heading.filter} ${
            priorityFilter !== 'all' ? heading[priorityTone(priorityFilter)] : ''
          }`}
        />
        <SelectInput
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          options={STATUS_FILTER_OPTIONS}
          triggerLabel={statusFilter === 'All' ? 'Status' : undefined}
          className={`${heading.filter} ${
            statusFilter !== 'All' ? heading[statusTone(statusFilter)] : ''
          }`}
        />
      </div>

      {selectedClientKey ? (
        displayedProjects.length === 0 ? (
          projectsEmpty
        ) : (
          displayedProjects.map((project) => {
            const stats = taskStatsByProject.get(project.id)
            const progress = stats?.total
              ? Math.round((stats.done / stats.total) * 100)
              : Number(project.progress || 0)
            const status = project.status || 'Active'
            return (
              <button
                key={project.id}
                type="button"
                className={phone.row}
                onClick={() => openProjectTasks(project)}
              >
                <span className={phone.main}>
                  <span className={phone.name}>{project.name}</span>
                  <span className={phone.sub}>
                    {[
                      `${project.priority || 'Medium'} priority`,
                      project.dueDate && `Due ${formatDate(project.dueDate)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className={styles.phoneProgress}>
                    <span className={styles.listProgressTrack}>
                      <span className={styles.progressFill} style={{ width: `${progress}%` }} />
                    </span>
                    <span className={phone.sub}>
                      {progress}%{stats?.total ? ` · ${stats.done}/${stats.total} tasks` : ''}
                    </span>
                  </span>
                </span>
                <Badge tone={statusTone(status)}>{status}</Badge>
                <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
              </button>
            )
          })
        )
      ) : clientGroups.length === 0 ? (
        clientsEmpty
      ) : (
        clientGroups.map((group) => (
          <button
            key={group.key}
            type="button"
            className={phone.row}
            onClick={() => openClientGroup(group)}
          >
            <span
              className={`${styles.clientBadgeIcon} ${
                group.isInternal ? styles.clientBadgeInternal : ''
              }`}
            >
              {group.isInternal ? <FolderKanban size={16} /> : <Building2 size={16} />}
            </span>
            <span className={phone.main}>
              <span className={phone.name}>{group.name}</span>
              <span className={phone.sub}>
                {[
                  `${group.projects.length} ${group.projects.length === 1 ? 'project' : 'projects'}`,
                  group.counts.active > 0 && `${group.counts.active} active`,
                  group.counts.planning > 0 && `${group.counts.planning} planning`,
                  group.counts.onHold > 0 && `${group.counts.onHold} on hold`,
                  group.counts.completed > 0 && `${group.counts.completed} completed`,
                  group.counts.dropped > 0 && `${group.counts.dropped} dropped`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {query.trim() && group.projects.length > 0 && (
                <span className={phone.sub}>{group.projects.map((p) => p.name).join(', ')}</span>
              )}
            </span>
            <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
          </button>
        ))
      )}
    </section>
  )

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        {selectedProject ? (
          <ExpandableSearch
            value={taskQuery}
            onChange={setTaskQuery}
            placeholder={`Search tasks in ${selectedProject.name}…`}
            label="Search project tasks"
            width={220}
          />
        ) : (
          <ExpandableSearch
            value={query}
            onChange={setQuery}
            placeholder="Search projects, clients, or leads…"
            label="Search projects"
            width={240}
          />
        )}
      </TopbarActions>

      {(selectedProject || (!isEmployeeRole && selectedClientKey)) && (
        <TopbarActions>
          {selectedProject ? (
            <>
              {!isEmployeeRole && (
                <>
                  <Button
                    variant="soft"
                    size="sm"
                    icon={Users}
                    onClick={() => openAssignModal(selectedProject)}
                    className={styles.barBtn}
                  >
                    Assign people
                  </Button>
                  <Button
                    variant="soft"
                    size="sm"
                    icon={Pencil}
                    onClick={() => openEdit(selectedProject)}
                    className={styles.barBtn}
                  >
                    Edit
                  </Button>
                </>
              )}
              <Button
                size="sm"
                icon={Plus}
                onClick={openCreateTask}
                aria-label="New task"
                data-mobile-icon=""
              >
                <span>New task</span>
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              icon={Plus}
              onClick={openCreate}
              aria-label="New project"
              data-mobile-icon=""
            >
              <span>New project</span>
            </Button>
          )}
        </TopbarActions>
      )}

      {routeProjectId && !selectedProject && (loading || error) ? (
        <DataStatus loading={loading} error={error} rows={4} label="Loading project" />
      ) : routeProjectId && !selectedProject ? (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={FolderKanban}
            title="Project not found"
            description={
              isEmployeeRole
                ? 'This project is not assigned to you or may have been removed.'
                : 'This project may have been deleted.'
            }
            action={
              <Button size="sm" onClick={() => navigate(projectsBasePath)}>
                Back to projects
              </Button>
            }
          />
        </div>
      ) : selectedProject ? (
        <>
          <section className={styles.overviewCard}>
            <div className={styles.overviewHead}>
              <div className={styles.overviewTitleBlock}>
                <h1 className={styles.overviewTitle}>{selectedProject.name}</h1>
                {selectedProject.client && (
                  <p className={styles.overviewClient}>
                    <Building2 size={13} />
                    <span>{selectedProject.client}</span>
                  </p>
                )}
              </div>

              {/* Phones: these are in the top bar on larger screens. */}
              {!isEmployeeRole && (
                <OverflowMenu
                  label="Project actions"
                  items={[
                    {
                      label: 'Assign people',
                      icon: Users,
                      onClick: () => openAssignModal(selectedProject),
                    },
                    {
                      label: 'Edit project',
                      icon: Pencil,
                      onClick: () => openEdit(selectedProject),
                    },
                    {
                      label: 'Delete project',
                      icon: Trash2,
                      onClick: () => setConfirmDelete(selectedProject),
                    },
                  ]}
                />
              )}

              <div className={styles.overviewBadges}>
                {isEmployeeRole ? (
                  <>
                    <Badge tone={statusTone(selectedProject.status || 'Active')}>
                      {selectedProject.status || 'Active'}
                    </Badge>
                    {selectedProject.priority && (
                      <Badge tone={priorityTone(selectedProject.priority)}>
                        {selectedProject.priority}
                      </Badge>
                    )}
                  </>
                ) : (
                  <>
                    <SelectInput
                      aria-label={`Status for ${selectedProject.name}`}
                      value={selectedProject.status || 'Active'}
                      options={STATUS_OPTIONS}
                      onChange={(e) => handleProjectStatusChange(selectedProject, e.target.value)}
                      className={`${styles.pillSelect} ${styles[`pillTone_${statusTone(selectedProject.status || 'Active')}`]}`}
                    />
                    <SelectInput
                      aria-label={`Priority for ${selectedProject.name}`}
                      value={selectedProject.priority || 'Medium'}
                      options={PRIORITY_OPTIONS}
                      onChange={(e) => handleProjectPriorityChange(selectedProject, e.target.value)}
                      className={`${styles.pillSelect} ${styles[`pillTone_${priorityTone(selectedProject.priority || 'Medium')}`]}`}
                    />
                  </>
                )}
              </div>
            </div>

            {selectedProject.description && (
              <p className={styles.overviewDesc}>{selectedProject.description}</p>
            )}

            {selectedProject.status === 'Dropped' && selectedProject.dropNote && (
              <div className={styles.overviewDropBanner}>
                <strong>Dropped reason:</strong> {selectedProject.dropNote}
              </div>
            )}

            <div className={styles.overviewMetaGrid}>
              <div className={styles.overviewMetric}>
                <span className={styles.overviewMetricLabel}>Timeline</span>
                <span className={styles.overviewMetricValue}>
                  {selectedProject.startDate || selectedProject.dueDate
                    ? [
                      selectedProject.startDate ? formatDate(selectedProject.startDate) : '—',
                      selectedProject.dueDate ? formatDate(selectedProject.dueDate) : '—',
                    ].join(' – ')
                    : 'Not scheduled'}
                </span>
              </div>

              <div className={styles.overviewMetric}>
                <div className={styles.overviewProgressHead}>
                  <span className={styles.overviewMetricLabel}>Progress</span>
                  <span className={styles.overviewProgressPct}>
                    {selectedStats?.total
                      ? `${selectedStats.done}/${selectedStats.total} · ${selectedProgress}%`
                      : `${selectedProgress}%`}
                  </span>
                </div>
                <div className={styles.overviewProgressTrack}>
                  <div
                    className={styles.overviewProgressFill}
                    style={{ width: `${selectedProgress}%` }}
                  />
                </div>
              </div>

              <div className={styles.overviewMetric}>
                <span className={styles.overviewMetricLabel}>Project lead</span>
                {selectedLead ? (
                  <span className={styles.overviewLead}>
                    <Avatar
                      name={selectedLead.name}
                      src={selectedLead.photoURL}
                      size="sm"
                      viewable={false}
                    />
                    <span className={styles.overviewMetricValue}>{selectedLead.name}</span>
                  </span>
                ) : (
                  <span className={styles.overviewMuted}>Unassigned</span>
                )}
              </div>

              <div className={styles.overviewMetric}>
                <span className={styles.overviewMetricLabel}>Team</span>
                <button
                  type="button"
                  className={styles.overviewTeamBtn}
                  onClick={() => !isEmployeeRole && openAssignModal(selectedProject)}
                  disabled={isEmployeeRole}
                  title={
                    selectedMembers.length
                      ? selectedMembers.map((m) => m.name).join(', ')
                      : 'Assign people'
                  }
                >
                  {selectedMembers.length > 0 ? (
                    <>
                      <span className={styles.avatarStack}>
                        {selectedMembers.slice(0, 4).map((m) => (
                          <span key={m.id} className={styles.stackItem}>
                            <Avatar name={m.name} src={m.photoURL} size="sm" viewable={false} />
                          </span>
                        ))}
                        {selectedMembers.length > 4 && (
                          <span className={styles.stackMore}>+{selectedMembers.length - 4}</span>
                        )}
                      </span>
                      <span className={styles.memberCount}>
                        {selectedMembers.length}{' '}
                        {selectedMembers.length === 1 ? 'member' : 'members'}
                      </span>
                    </>
                  ) : (
                    <span className={styles.overviewMuted}>Assign people</span>
                  )}
                </button>
              </div>
            </div>
          </section>

          <section className={styles.tasksCard}>
            <div className={styles.tasksToolbar}>
              <div className={styles.tasksHeading}>
                <h3 className={styles.tasksTitle}>Tasks</h3>
                <span className={styles.countMeta}>
                  {selectedProjectTasks.length}{' '}
                  {selectedProjectTasks.length === 1 ? 'task' : 'tasks'}
                </span>
              </div>

              <div className={styles.filters}>
                <SelectInput
                  aria-label="Filter project tasks by status"
                  value={taskStatusFilter}
                  onChange={(e) => setTaskStatusFilter(e.target.value)}
                  options={TASK_STATUS_FILTER_OPTIONS}
                  className={styles.filterSelect}
                />
                {taskStatusFilter !== 'all' && (
                  <button
                    type="button"
                    className={styles.clearFiltersBtn}
                    onClick={() => setTaskStatusFilter('all')}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {selectedProjectTasks.length === 0 ? (
              <div className={styles.emptyTasks}>
                <EmptyState
                  icon={CheckSquare}
                  title={
                    taskStatusFilter !== 'all' || taskQuery
                      ? 'No matching tasks'
                      : 'No tasks in this project yet'
                  }
                  description={
                    taskStatusFilter !== 'all' || taskQuery
                      ? 'Try clearing the filter or search term.'
                      : 'Add tasks to track progress and assign work for this project.'
                  }
                  action={
                    taskStatusFilter === 'all' && !taskQuery ? (
                      <Button size="sm" icon={Plus} onClick={openCreateTask}>
                        New task
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={`${styles.table} ${phone.hideTable}`}>
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Assignee</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Due date</th>
                      {(!isEmployeeRole ||
                        selectedProjectTasks.some((t) => isTaskCreatedByEmployee(t, user, me))) && (
                        <th className={styles.actionsCol} />
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedProjectTasks.map((task) => {
                      const status = resolveTaskStatus(task)
                      const isDone = status === 'done'
                      const isClosed = isDone || status === 'dropped'
                      const completedDate = isDone
                        ? timestampToISODate(task.completedAt || task.updatedAt)
                        : ''
                      const canEditTask = !isEmployeeRole || isTaskAssignedToEmployee(task, me, employees)
                      const canModifyTask = !isEmployeeRole || isTaskCreatedByEmployee(task, user, me)
                      const showActionsCol =
                        !isEmployeeRole ||
                        selectedProjectTasks.some((t) => isTaskCreatedByEmployee(t, user, me))
                      const resolvedAssignees = resolveTaskAssignees(task, employees)
                      const assigneeDisplayName = resolvedAssignees.names.join(', ')
                      const dueDate = task.dueDate || task.date || ''
                      const isOverdue = Boolean(dueDate && dueDate < today && !isClosed)

                      return (
                        <tr
                          key={task.id}
                          className={`${styles.taskRowClickable} ${isClosed ? styles.rowDone : ''}`}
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
                                  <span className={styles.dropNoteText}>
                                    Dropped: {task.dropNote}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>
                            {resolvedAssignees.members.length > 1 ? (
                              <div className={styles.assignee} title={assigneeDisplayName}>
                                <span className={styles.avatarStack}>
                                  {resolvedAssignees.members.slice(0, 3).map((emp) => (
                                    <span key={emp.id} className={styles.stackItem}>
                                      <Avatar
                                        name={emp.name}
                                        src={emp.photoURL}
                                        size="sm"
                                        viewable={false}
                                      />
                                    </span>
                                  ))}
                                  {resolvedAssignees.members.length > 3 && (
                                    <span className={styles.stackMore}>
                                      +{resolvedAssignees.members.length - 3}
                                    </span>
                                  )}
                                </span>
                                <span className={styles.assigneeName}>
                                  {resolvedAssignees.members[0].name} +
                                  {resolvedAssignees.members.length - 1}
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
                            {canEditTask ? (
                              <SelectInput
                                aria-label={`Status for ${task.title}`}
                                value={status}
                                options={TASK_STATUS_OPTIONS}
                                onChange={(e) => handleTaskStatusChange(task, e.target.value)}
                                className={`${styles.statusSelect} ${styles[taskStatusClassKey(status)]}`}
                              />
                            ) : (
                              <span
                                className={`${styles.readOnlyStatus} ${styles[taskStatusClassKey(status)]}`}
                              >
                                {TASK_STATUS_LABEL[status] || 'To do'}
                              </span>
                            )}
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
                          {showActionsCol && (
                            <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
                              {canModifyTask && (
                                <div className={styles.rowActions}>
                                  <button
                                    type="button"
                                    className={styles.iconBtn}
                                    onClick={() => openEditTask(task)}
                                    aria-label={`Edit ${task.title}`}
                                    title="Edit task"
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                                    onClick={() => setConfirmDeleteTask(task)}
                                    aria-label={`Delete ${task.title}`}
                                    title="Delete task"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                <TaskPhoneList
                  today={today}
                  onOpen={setDetailTaskId}
                  items={selectedProjectTasks.map((task) => {
                    const assignees = resolveTaskAssignees(task, employees)
                    return {
                      id: task.id,
                      title: task.title,
                      assignees: assignees.members.length
                        ? assignees.members
                        : assignees.names.map((name) => ({ name })),
                      status: resolveTaskStatus(task),
                      dueDate: task.dueDate || task.date || '',
                    }
                  })}
                />
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <div className={styles.toolbar}>
            <div className={styles.filters}>
              {!isEmployeeRole && !selectedClientKey && (
                <div className={styles.tabs} role="tablist" aria-label="Filter by organization">
                  {organizationFilterOptions.map((org) => (
                    <button
                      key={org.value}
                      type="button"
                      role="tab"
                      aria-selected={orgFilter === org.value}
                      className={`${styles.tab} ${orgFilter === org.value ? styles.tabActive : ''}`}
                      onClick={() => setOrgFilter(org.value)}
                    >
                      {org.label}
                    </button>
                  ))}
                </div>
              )}
              <SelectInput
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={STATUS_FILTER_OPTIONS}
                className={`${styles.filterSelect} ${styles.wideOnly}`}
              />
              <SelectInput
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                options={PRIORITY_FILTER_OPTIONS}
                className={`${styles.filterSelect} ${styles.wideOnly}`}
              />
              {hasExtraFilters && (
                <button type="button" className={styles.clearFiltersBtn} onClick={clearFilters}>
                  Clear
                </button>
              )}
            </div>
            <div className={styles.toolbarRight}>
              <span className={styles.countMeta}>
                {selectedClientKey
                  ? `${displayedProjects.length} ${displayedProjects.length === 1 ? 'project' : 'projects'}`
                  : `${clientGroups.length} ${clientGroups.length === 1 ? 'client' : 'clients'} · ${filtered.length} ${filtered.length === 1 ? 'project' : 'projects'}`}
              </span>
              <div className={styles.viewToggle} role="group" aria-label="Projects layout">
                <button
                  type="button"
                  className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
                  onClick={() => handleViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  aria-label="Grid view"
                  title="Grid view"
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
                  onClick={() => handleViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  aria-label="List view"
                  title="List view"
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {loading || error ? (
            <DataStatus loading={loading} error={error} rows={4} label="Loading projects" />
          ) : (
            phoneListCard
          )}

          {loading || error ? null : !selectedClientKey ? (
            clientGroups.length === 0 ? (
              <div className={`${styles.emptyWrap} ${styles.wideOnly}`}>
                {clientsEmpty}
              </div>
            ) : viewMode === 'list' ? (
              <section className={`${styles.listCard} ${styles.wideOnly}`}>
                <div className={styles.tableWrap}>
                  <table className={styles.projectTable}>
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>Projects</th>
                        <th>Status</th>
                        <th>Team</th>
                        <th className={styles.actionsCol} />
                      </tr>
                    </thead>
                    <tbody>
                      {clientGroups.map((group) => (
                        <tr
                          key={group.key}
                          className={styles.projectRow}
                          onClick={() => openClientGroup(group)}
                        >
                          <td>
                            <div className={styles.clientListLead}>
                              <span
                                className={`${styles.clientBadgeIcon} ${
                                  group.isInternal ? styles.clientBadgeInternal : ''
                                }`}
                              >
                                {group.isInternal ? (
                                  <FolderKanban size={15} />
                                ) : (
                                  <Building2 size={15} />
                                )}
                              </span>
                              <div className={styles.listProjectCell}>
                                <span className={styles.listProjectName}>{group.name}</span>
                                {query.trim() && group.projects.length > 0 && (
                                  <span className={styles.listProjectDesc}>
                                    {group.projects
                                      .slice(0, 3)
                                      .map((p) => p.name)
                                      .join(', ')}
                                    {group.projects.length > 3
                                      ? ` +${group.projects.length - 3}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={styles.clientCountText}>
                              {group.projects.length}{' '}
                              {group.projects.length === 1 ? 'project' : 'projects'}
                            </span>
                          </td>
                          <td>
                            {group.projects.length > 0 ? (
                              <div className={styles.badges}>
                                {group.counts.active > 0 && (
                                  <Badge tone="success">{group.counts.active} Active</Badge>
                                )}
                                {group.counts.planning > 0 && (
                                  <Badge tone="info">{group.counts.planning} Planning</Badge>
                                )}
                                {group.counts.onHold > 0 && (
                                  <Badge tone="warning">{group.counts.onHold} On hold</Badge>
                                )}
                                {group.counts.completed > 0 && (
                                  <Badge tone="purple">{group.counts.completed} Completed</Badge>
                                )}
                                {group.counts.dropped > 0 && (
                                  <Badge tone="danger">{group.counts.dropped} Dropped</Badge>
                                )}
                              </div>
                            ) : (
                              <span className={styles.muted}>—</span>
                            )}
                          </td>
                          <td>
                            {group.members.length === 1 ? (
                              <div className={styles.membersStatic}>
                                <Avatar
                                  name={group.members[0].name}
                                  src={group.members[0].photoURL}
                                  size="sm"
                                  viewable={false}
                                />
                                <span className={styles.leadName}>{group.members[0].name}</span>
                              </div>
                            ) : group.members.length > 1 ? (
                              <div className={styles.membersStatic}>
                                <span className={styles.avatarStack}>
                                  {group.members.slice(0, 3).map((m) => (
                                    <span key={m.id} className={styles.stackItem}>
                                      <Avatar name={m.name} src={m.photoURL} size="sm" viewable={false} />
                                    </span>
                                  ))}
                                  {group.members.length > 3 && (
                                    <span className={styles.stackMore}>+{group.members.length - 3}</span>
                                  )}
                                </span>
                                <span className={styles.memberCount}>{group.members.length}</span>
                              </div>
                            ) : (
                              <span className={styles.muted}>—</span>
                            )}
                          </td>
                          <td className={styles.actionsCol}>
                            <ChevronRight size={15} className={styles.clientRowChevron} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : (
              <div className={`${styles.grid} ${styles.wideOnly}`}>
                {clientGroups.map((group) => (
                  <article
                    key={group.key}
                    className={`${styles.card} ${styles.cardClickable} ${styles.clientCard} ${
                      group.allClosed ? styles.clientCardClosed : ''
                    }`}
                    onClick={() => openClientGroup(group)}
                  >
                    <div className={styles.clientCardHead}>
                      <div className={styles.clientCardTitleWrap}>
                        <span
                          className={`${styles.clientBadgeIcon} ${
                            group.isInternal ? styles.clientBadgeInternal : ''
                          }`}
                        >
                          {group.isInternal ? (
                            <FolderKanban size={16} />
                          ) : (
                            <Building2 size={16} />
                          )}
                        </span>
                        <div className={styles.clientCardTitleBlock}>
                          <h2 className={styles.title}>{group.name}</h2>
                          <span className={styles.clientCardSub}>
                            {group.projects.length}{' '}
                            {group.projects.length === 1 ? 'project' : 'projects'}
                          </span>
                        </div>
                      </div>
                      <ChevronRight size={16} className={styles.clientCardChevron} />
                    </div>

                    {group.projects.length > 0 && (
                      <div className={styles.badges}>
                        {group.counts.active > 0 && (
                          <Badge tone="success">{group.counts.active} Active</Badge>
                        )}
                        {group.counts.planning > 0 && (
                          <Badge tone="info">{group.counts.planning} Planning</Badge>
                        )}
                        {group.counts.onHold > 0 && (
                          <Badge tone="warning">{group.counts.onHold} On hold</Badge>
                        )}
                        {group.counts.completed > 0 && (
                          <Badge tone="purple">{group.counts.completed} Completed</Badge>
                        )}
                        {group.counts.dropped > 0 && (
                          <Badge tone="danger">{group.counts.dropped} Dropped</Badge>
                        )}
                      </div>
                    )}

                    {query.trim() && group.projects.length > 0 && (
                      <p className={styles.clientMatchPreview}>
                        {group.projects
                          .slice(0, 3)
                          .map((p) => p.name)
                          .join(' · ')}
                        {group.projects.length > 3 ? ` +${group.projects.length - 3} more` : ''}
                      </p>
                    )}

                    {group.members.length > 0 && (
                      <div className={styles.cardFoot}>
                        <div className={styles.membersStatic}>
                          {group.members.length === 1 ? (
                            <>
                              <Avatar
                                name={group.members[0].name}
                                src={group.members[0].photoURL}
                                size="sm"
                                viewable={false}
                              />
                              <span className={styles.leadName}>{group.members[0].name}</span>
                            </>
                          ) : (
                            <>
                              <span className={styles.avatarStack}>
                                {group.members.slice(0, 4).map((m) => (
                                  <span key={m.id} className={styles.stackItem}>
                                    <Avatar name={m.name} src={m.photoURL} size="sm" viewable={false} />
                                  </span>
                                ))}
                                {group.members.length > 4 && (
                                  <span className={styles.stackMore}>+{group.members.length - 4}</span>
                                )}
                              </span>
                              <span className={styles.memberCount}>{group.members.length} people</span>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )
          ) : displayedProjects.length === 0 ? (
            <div className={`${styles.emptyWrap} ${styles.wideOnly}`}>
              {projectsEmpty}
            </div>
          ) : viewMode === 'list' ? (
            <section className={`${styles.listCard} ${styles.wideOnly}`}>
              <div className={styles.tableWrap}>
                <table className={styles.projectTable}>
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Team</th>
                      <th>Progress</th>
                      <th>Due date</th>
                      {!isEmployeeRole && <th className={styles.actionsCol} />}
                    </tr>
                  </thead>
                  <tbody>
                    {displayedProjects.map((project) => {
                      const members = resolveProjectMemberIds(project)
                        .map((id) => employeeById[id])
                        .filter(Boolean)
                      const tStats = taskStatsByProject.get(project.id)
                      const progress = tStats?.total
                        ? Math.round((tStats.done / tStats.total) * 100)
                        : Number(project.progress || 0)

                      return (
                        <tr
                          key={project.id}
                          className={styles.projectRow}
                          onClick={() => openProjectTasks(project)}
                        >
                          <td>
                            <div className={styles.listProjectCell}>
                              <span className={styles.listProjectName}>{project.name}</span>
                              {project.status === 'Dropped' && project.dropNote ? (
                                <span className={styles.dropNoteText}>Dropped: {project.dropNote}</span>
                              ) : project.description ? (
                                <span className={styles.listProjectDesc}>{project.description}</span>
                              ) : null}
                            </div>
                          </td>
                          <td onClick={(e) => !isEmployeeRole && e.stopPropagation()}>
                            {isEmployeeRole ? (
                              <Badge tone={statusTone(project.status || 'Active')}>
                                {project.status || 'Active'}
                              </Badge>
                            ) : (
                              <SelectInput
                                aria-label={`Status for ${project.name}`}
                                value={project.status || 'Active'}
                                options={STATUS_OPTIONS}
                                onChange={(e) => handleProjectStatusChange(project, e.target.value)}
                                className={`${styles.pillSelect} ${styles[`pillTone_${statusTone(project.status || 'Active')}`]}`}
                              />
                            )}
                          </td>
                          <td onClick={(e) => !isEmployeeRole && e.stopPropagation()}>
                            {isEmployeeRole ? (
                              project.priority ? (
                                <Badge tone={priorityTone(project.priority)}>{project.priority}</Badge>
                              ) : (
                                <span className={styles.muted}>—</span>
                              )
                            ) : (
                              <SelectInput
                                aria-label={`Priority for ${project.name}`}
                                value={project.priority || 'Medium'}
                                options={PRIORITY_OPTIONS}
                                onChange={(e) => handleProjectPriorityChange(project, e.target.value)}
                                className={`${styles.pillSelect} ${styles[`pillTone_${priorityTone(project.priority || 'Medium')}`]}`}
                              />
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.membersBtn}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (!isEmployeeRole) openAssignModal(project)
                              }}
                              disabled={isEmployeeRole}
                              title={
                                members.length
                                  ? `Assigned: ${members.map((m) => m.name).join(', ')}`
                                  : 'Assign people'
                              }
                            >
                              {members.length === 1 ? (
                                <>
                                  <Avatar
                                    name={members[0].name}
                                    src={members[0].photoURL}
                                    size="sm"
                                    viewable={false}
                                  />
                                  <span className={styles.leadName}>{members[0].name}</span>
                                </>
                              ) : members.length > 1 ? (
                                <>
                                  <span className={styles.avatarStack}>
                                    {members.slice(0, 3).map((m) => (
                                      <span key={m.id} className={styles.stackItem}>
                                        <Avatar name={m.name} src={m.photoURL} size="sm" viewable={false} />
                                      </span>
                                    ))}
                                    {members.length > 3 && (
                                      <span className={styles.stackMore}>+{members.length - 3}</span>
                                    )}
                                  </span>
                                  <span className={styles.memberCount}>{members.length}</span>
                                </>
                              ) : (
                                <span className={styles.muted}>Unassigned</span>
                              )}
                            </button>
                          </td>
                          <td>
                            <div className={styles.listProgress}>
                              <div className={styles.listProgressTrack}>
                                <div className={styles.progressFill} style={{ width: `${progress}%` }} />
                              </div>
                              <span className={styles.listProgressText}>
                                {progress}%
                                {tStats?.total ? (
                                  <span className={styles.listTaskCount}>
                                    {' '}
                                    ({tStats.done}/{tStats.total})
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          </td>
                          <td>
                            {project.dueDate ? (
                              <span className={styles.dueDate}>
                                <CalendarDays size={12} />
                                {formatDate(project.dueDate)}
                              </span>
                            ) : (
                              <span className={styles.muted}>—</span>
                            )}
                          </td>
                          {!isEmployeeRole && (
                            <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
                              <div className={styles.rowActions}>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  onClick={() => openAssignModal(project)}
                                  aria-label={`Assign people to ${project.name}`}
                                  title="Assign people"
                                >
                                  <Users size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  onClick={() => openEdit(project)}
                                  aria-label={`Edit ${project.name}`}
                                  title="Edit project"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                                  onClick={() => setConfirmDelete(project)}
                                  aria-label={`Delete ${project.name}`}
                                  title="Delete project"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <div className={`${styles.grid} ${styles.wideOnly}`}>
              {displayedProjects.map((project) => {
                const members = resolveProjectMemberIds(project)
                  .map((id) => employeeById[id])
                  .filter(Boolean)
                const tStats = taskStatsByProject.get(project.id)
                const progress = tStats?.total
                  ? Math.round((tStats.done / tStats.total) * 100)
                  : Number(project.progress || 0)

                return (
                  <article
                    key={project.id}
                    className={`${styles.card} ${styles.cardClickable}`}
                    onClick={() => openProjectTasks(project)}
                  >
                    <div className={styles.cardTop}>
                      <div
                        className={styles.badges}
                        onClick={(e) => !isEmployeeRole && e.stopPropagation()}
                      >
                        {isEmployeeRole ? (
                          <>
                            <Badge tone={statusTone(project.status || 'Active')}>
                              {project.status || 'Active'}
                            </Badge>
                            {project.priority && (
                              <Badge tone={priorityTone(project.priority)}>{project.priority}</Badge>
                            )}
                          </>
                        ) : (
                          <>
                            <SelectInput
                              aria-label={`Status for ${project.name}`}
                              value={project.status || 'Active'}
                              options={STATUS_OPTIONS}
                              onChange={(e) => handleProjectStatusChange(project, e.target.value)}
                              className={`${styles.pillSelect} ${styles[`pillTone_${statusTone(project.status || 'Active')}`]}`}
                            />
                            <SelectInput
                              aria-label={`Priority for ${project.name}`}
                              value={project.priority || 'Medium'}
                              options={PRIORITY_OPTIONS}
                              onChange={(e) => handleProjectPriorityChange(project, e.target.value)}
                              className={`${styles.pillSelect} ${styles[`pillTone_${priorityTone(project.priority || 'Medium')}`]}`}
                            />
                          </>
                        )}
                      </div>
                      {!isEmployeeRole && (
                        <div className={styles.cardActions} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => openAssignModal(project)}
                            aria-label={`Assign people to ${project.name}`}
                            title="Assign people"
                          >
                            <Users size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => openEdit(project)}
                            aria-label={`Edit ${project.name}`}
                            title="Edit project"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                            onClick={() => setConfirmDelete(project)}
                            aria-label={`Delete ${project.name}`}
                            title="Delete project"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className={styles.cardBody}>
                      <h2 className={styles.title}>{project.name}</h2>
                      {project.client && (
                        <p className={styles.client}>
                          <Building2 size={13} />
                          <span>{project.client}</span>
                        </p>
                      )}
                      {project.description && <p className={styles.desc}>{project.description}</p>}
                      {project.status === 'Dropped' && project.dropNote && (
                        <p className={styles.dropNote}>Dropped: {project.dropNote}</p>
                      )}
                    </div>

                    <div className={styles.progressWrap}>
                      <div className={styles.progressHead}>
                        <span className={styles.progressLabel}>Progress</span>
                        <span className={styles.progressVal}>{progress}%</span>
                      </div>
                      <div className={styles.progressTrack}>
                        <div className={styles.progressFill} style={{ width: `${progress}%` }} />
                      </div>
                    </div>

                    <div className={styles.cardFoot}>
                      <button
                        type="button"
                        className={styles.membersBtn}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!isEmployeeRole) openAssignModal(project)
                        }}
                        disabled={isEmployeeRole}
                        title={
                          members.length
                            ? `Assigned: ${members.map((m) => m.name).join(', ')}`
                            : 'Assign people'
                        }
                      >
                        {members.length === 1 ? (
                          <>
                            <Avatar
                              name={members[0].name}
                              src={members[0].photoURL}
                              size="sm"
                              viewable={false}
                            />
                            <span className={styles.leadName}>{members[0].name}</span>
                          </>
                        ) : members.length > 1 ? (
                          <>
                            <span className={styles.avatarStack}>
                              {members.slice(0, 4).map((m) => (
                                <span key={m.id} className={styles.stackItem}>
                                  <Avatar name={m.name} src={m.photoURL} size="sm" viewable={false} />
                                </span>
                              ))}
                              {members.length > 4 && (
                                <span className={styles.stackMore}>+{members.length - 4}</span>
                              )}
                            </span>
                            <span className={styles.memberCount}>{members.length} people</span>
                          </>
                        ) : (
                          <span className={styles.muted}>Unassigned</span>
                        )}
                      </button>
                      <div className={styles.metaRight}>
                        {tStats?.total ? (
                          <span className={styles.metaChip} title="Linked tasks">
                            <CheckSquare size={12} />
                            {tStats.done}/{tStats.total}
                          </span>
                        ) : null}
                        {project.dueDate && (
                          <span className={styles.metaChip} title="Due date">
                            <CalendarDays size={12} />
                            {formatDate(project.dueDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingId ? 'Edit project' : 'New project'}
        width={480}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="project-form" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create project'}
            </Button>
          </>
        }
      >
        <form id="project-form" onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <FormField label="Project name" htmlFor="proj-name" required>
            <TextInput
              id="proj-name"
              name="name"
              placeholder="e.g. Website Redesign"
              value={form.name}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Client" htmlFor="proj-client">
              <SelectInput
                id="proj-client"
                name="client"
                value={form.client}
                onChange={handleField}
                options={clientOptions}
                disabled={saving}
              />
            </FormField>

            <FormField label="Project lead" htmlFor="proj-lead">
              <SelectInput
                id="proj-lead"
                name="leadId"
                value={form.leadId}
                onChange={handleField}
                options={leadOptions}
                searchable
                searchPlaceholder="Search employee…"
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Assigned people">
            <PeopleMultiSelect
              employees={activeEmployees}
              selectedIds={form.memberIds}
              onChange={(ids) => setForm((prev) => ({ ...prev, memberIds: ids }))}
              disabled={saving}
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Status" htmlFor="proj-status">
              <SelectInput
                id="proj-status"
                name="status"
                value={form.status}
                onChange={handleField}
                options={STATUS_OPTIONS}
                disabled={saving}
              />
            </FormField>

            <FormField label="Priority" htmlFor="proj-priority">
              <SelectInput
                id="proj-priority"
                name="priority"
                value={form.priority}
                onChange={handleField}
                options={PRIORITY_OPTIONS}
                disabled={saving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Start date" htmlFor="proj-start">
              <TextInput
                id="proj-start"
                name="startDate"
                type="date"
                value={form.startDate}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>

            <FormField label="Due date" htmlFor="proj-due">
              <TextInput
                id="proj-due"
                name="dueDate"
                type="date"
                value={form.dueDate}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          </div>

          {form.status === 'Dropped' && (
            <FormField label="Drop reason / note" htmlFor="proj-drop-note" required>
              <TextareaInput
                id="proj-drop-note"
                name="dropNote"
                rows={2}
                placeholder="Explain why this project is being dropped…"
                value={form.dropNote}
                onChange={handleField}
                disabled={saving}
              />
            </FormField>
          )}

          <FormField label="Description" htmlFor="proj-desc">
            <TextareaInput
              id="proj-desc"
              name="description"
              rows={2}
              placeholder="Scope, goals, or key deliverables…"
              value={form.description}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          {formError && <p className={styles.formError}>{formError}</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(assignModalProject)}
        onClose={() => !assignSaving && setAssignModalProject(null)}
        title="Assign people"
        subtitle={assignModalProject?.name || ''}
        width={400}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setAssignModalProject(null)}
              disabled={assignSaving}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveAssign} disabled={assignSaving}>
              {assignSaving ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <PeoplePicker
          employees={activeEmployees}
          selectedIds={assignIds}
          onChange={setAssignIds}
          disabled={assignSaving}
        />
      </Modal>

      <Modal
        open={taskModalOpen}
        onClose={() => !taskSaving && setTaskModalOpen(false)}
        title={editingTaskId ? 'Edit task' : 'New task'}
        subtitle={selectedProject?.name || ''}
        width={480}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setTaskModalOpen(false)}
              disabled={taskSaving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="project-task-form" disabled={taskSaving}>
              {taskSaving ? 'Saving…' : editingTaskId ? 'Save changes' : 'Create task'}
            </Button>
          </>
        }
      >
        <form id="project-task-form" onSubmit={handleTaskSubmit} className={styles.modalForm} noValidate>
          <FormField label="Task title" htmlFor="ptask-title" required>
            <TextInput
              id="ptask-title"
              name="title"
              placeholder="e.g. Finalize homepage responsive layout"
              value={taskForm.title}
              onChange={handleTaskField}
              disabled={taskSaving}
              autoFocus
            />
          </FormField>

          {!isEmployeeRole && (
            <FormField label="Assignees" htmlFor="ptask-assignee">
              <MultiSelectInput
                id="ptask-assignee"
                name="assigneeIds"
                value={taskForm.assigneeIds}
                onChange={handleTaskField}
                options={leadOptions}
                placeholder="Unassigned"
                searchPlaceholder="Search employee…"
                disabled={taskSaving}
              />
            </FormField>
          )}

          <div className={styles.formRow}>
            <FormField label="Status" htmlFor="ptask-status">
              <SelectInput
                id="ptask-status"
                name="status"
                value={taskForm.status}
                onChange={handleTaskField}
                options={TASK_STATUS_OPTIONS}
                disabled={taskSaving}
              />
            </FormField>

            <FormField label="Priority" htmlFor="ptask-priority">
              <SelectInput
                id="ptask-priority"
                name="priority"
                value={taskForm.priority}
                onChange={handleTaskField}
                options={PRIORITY_OPTIONS}
                disabled={taskSaving}
              />
            </FormField>
          </div>

          <div className={styles.formRow}>
            <FormField label="Due date" htmlFor="ptask-due">
              <TextInput
                id="ptask-due"
                name="dueDate"
                type="date"
                value={taskForm.dueDate}
                onChange={handleTaskField}
                disabled={taskSaving}
              />
            </FormField>

            <FormField label="Time" htmlFor="ptask-time">
              <TextInput
                id="ptask-time"
                name="dueTime"
                type="time"
                placeholder="Optional"
                value={taskForm.dueTime}
                onChange={handleTaskField}
                disabled={taskSaving}
              />
            </FormField>
          </div>

          {taskForm.status === 'dropped' && (
            <FormField label="Drop reason / note" htmlFor="ptask-drop-note" required>
              <TextareaInput
                id="ptask-drop-note"
                name="dropNote"
                rows={2}
                placeholder="Why is this task being dropped?"
                value={taskForm.dropNote}
                onChange={handleTaskField}
                disabled={taskSaving}
              />
            </FormField>
          )}

          <FormField label="Notes" htmlFor="ptask-notes">
            <TextareaInput
              id="ptask-notes"
              name="notes"
              rows={2}
              placeholder="Optional details or links…"
              value={taskForm.notes}
              onChange={handleTaskField}
              disabled={taskSaving}
            />
          </FormField>

          {taskFormError && <p className={styles.formError}>{taskFormError}</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(dropPrompt)}
        onClose={() => !dropPrompt?.saving && setDropPrompt(null)}
        title={dropPrompt?.kind === 'project' ? 'Drop project' : 'Drop task'}
        subtitle={
          dropPrompt?.kind === 'project'
            ? dropPrompt?.project?.name || ''
            : dropPrompt?.task?.title || ''
        }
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
            <Button type="submit" size="sm" form="project-drop-note-form" disabled={dropPrompt?.saving}>
              {dropPrompt?.saving ? 'Saving…' : 'Confirm drop'}
            </Button>
          </>
        }
      >
        <form
          id="project-drop-note-form"
          onSubmit={handleConfirmTaskDrop}
          className={styles.modalForm}
          noValidate
        >
          <FormField label="Reason / Note" htmlFor="project-drop-reason" required>
            <TextareaInput
              id="project-drop-reason"
              name="dropNote"
              rows={3}
              placeholder={
                dropPrompt?.kind === 'project'
                  ? 'Why is this project being dropped?'
                  : 'Why is this task being dropped?'
              }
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
        projectName={selectedProject?.name || detailTask?.projectName || ''}
        assignees={detailTaskAssignees?.members || []}
        assigneeNames={detailTaskAssignees?.names || []}
        currentEmployeeId={me?.id || ''}
        today={today}
        canEdit={!isEmployeeRole || isTaskCreatedByEmployee(detailTask, user, me)}
        canToggleDone={Boolean(
          detailTask && (!isEmployeeRole || isTaskAssignedToEmployee(detailTask, me, employees)),
        )}
        onEdit={openEditTask}
        onDelete={(t) => setConfirmDeleteTask(t)}
        onToggleDone={handleToggleTaskDone}
        onStatusChange={handleTaskStatusChange}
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

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete project"
        message={
          confirmDelete
            ? (() => {
                const projNameKey = String(confirmDelete.name || '').trim().toLowerCase()
                const count = tasks.filter(
                  (t) =>
                    t.projectId === confirmDelete.id ||
                    (!t.projectId &&
                      projNameKey &&
                      String(t.projectName || '').trim().toLowerCase() === projNameKey),
                ).length
                return count > 0
                  ? `Delete "${confirmDelete.name}" and its ${count} related ${count === 1 ? 'task' : 'tasks'}? This cannot be undone.`
                  : `Delete "${confirmDelete.name}"? Any tasks linked to this project will also be deleted.`
              })()
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ProjectsPage
