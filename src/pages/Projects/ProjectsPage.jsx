import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Building2,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  FolderKanban,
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
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { createProject, deleteProject, updateProject } from '../../services/db/projectsService.js'
import { formatDate } from '../../utils/date.js'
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
import styles from './ProjectsPage.module.css'

const STATUS_OPTIONS = ['Planning', 'Active', 'On hold', 'Completed', 'Dropped']
const STATUS_FILTER_OPTIONS = [
  { value: 'All', label: 'All statuses' },
  { value: 'Active', label: 'Active' },
  { value: 'Planning', label: 'Planning' },
  { value: 'On hold', label: 'On hold' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Dropped', label: 'Dropped' },
]
const PRIORITY_OPTIONS = ['High', 'Medium', 'Low']
const PRIORITY_FILTER_OPTIONS = [
  { value: 'all', label: 'All priorities' },
  ...PRIORITY_OPTIONS.map((p) => ({ value: p, label: p })),
]

const statusTone = (status) => {
  if (status === 'Active') return 'success'
  if (status === 'Planning') return 'info'
  if (status === 'On hold') return 'warning'
  if (status === 'Dropped') return 'danger'
  if (status === 'Completed') return 'neutral'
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

function ProjectsPage() {
  const { isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { organizations } = useOrganizations()
  const { projects, loading, error } = useProjects()
  const { clients } = useClients()
  const { tasks } = useAllTasks()

  const [statusFilter, setStatusFilter] = useState('All')
  const [orgFilter, setOrgFilter] = useState('all')
  const [clientFilter, setClientFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [assignModalProject, setAssignModalProject] = useState(null)
  const [assignIds, setAssignIds] = useState([])
  const [assignSaving, setAssignSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const employeeById = useMemo(
    () => Object.fromEntries(employees.map((e) => [e.id, e])),
    [employees],
  )

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status !== 'Inactive')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [employees],
  )

  const leadOptions = useMemo(
    () => [
      { value: '', label: 'Unassigned' },
      ...activeEmployees.map((e) => ({
        value: e.id,
        label: e.name,
        sublabel: [e.code, e.department].filter(Boolean).join(' · '),
        avatar: e.photoURL || '',
        avatarName: e.name,
      })),
    ],
    [activeEmployees],
  )

  const clientOptions = useMemo(() => {
    const names = new Set()
    clients.forEach((c) => {
      const label = c.displayName || c.company || c.name
      if (label) names.add(label)
    })
    return [
      { value: '', label: 'Internal / No client' },
      ...[...names].sort().map((label) => ({ value: label, label })),
    ]
  }, [clients])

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
    const opts = [{ value: 'all', label: 'All organizations' }]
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

  const clientFilterOptions = useMemo(() => {
    const names = new Set()
    clients.forEach((c) => {
      const label = c.displayName || c.company || c.name
      if (label) names.add(label)
    })
    projects.forEach((p) => {
      if (p.client) names.add(p.client)
    })
    return [
      { value: 'all', label: 'All clients' },
      { value: '__internal__', label: 'Internal / No client' },
      ...[...names].sort().map((label) => ({ value: label, label })),
    ]
  }, [clients, projects])

  const taskStatsByProject = useMemo(() => {
    const map = new Map()
    tasks.forEach((t) => {
      if (!t.projectId) return
      const cur = map.get(t.projectId) || { total: 0, done: 0 }
      cur.total += 1
      if (t.done || t.status === 'done') cur.done += 1
      map.set(t.projectId, cur)
    })
    return map
  }, [tasks])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((p) => {
      const st = p.status || 'Active'
      if (statusFilter !== 'All' && st !== statusFilter) return false
      if (priorityFilter !== 'all' && (p.priority || 'Medium') !== priorityFilter) return false

      if (clientFilter === '__internal__') {
        if (String(p.client || '').trim()) return false
      } else if (clientFilter !== 'all' && String(p.client || '').trim() !== clientFilter) {
        return false
      }

      const memberIds = resolveProjectMemberIds(p)

      if (orgFilter !== 'all') {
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
      return [p.name, p.client, p.description, lead?.name, ...memberNames, st].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [
    projects,
    statusFilter,
    orgFilter,
    clientFilter,
    priorityFilter,
    query,
    employeeById,
    clientByName,
    recordMatchesOrg,
  ])

  const hasExtraFilters =
    statusFilter !== 'All' ||
    orgFilter !== 'all' ||
    clientFilter !== 'all' ||
    priorityFilter !== 'all'

  const clearFilters = () => {
    setStatusFilter('All')
    setOrgFilter('all')
    setClientFilter('all')
    setPriorityFilter('all')
  }

  const openCreate = () => {
    setEditingId('')
    setForm(emptyForm())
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

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteProject(confirmDelete.id)
      setToast(`Deleted project "${confirmDelete.name}".`)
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
          placeholder="Search projects, clients, or leads…"
          label="Search projects"
          width={240}
        />
      </TopbarActions>

      {!isEmployeeRole && (
        <TopbarActions>
          <Button icon={Plus} onClick={openCreate}>
            New project
          </Button>
        </TopbarActions>
      )}

      <div className={styles.toolbar}>
        <div className={styles.filters}>
          <SelectInput
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={STATUS_FILTER_OPTIONS}
            className={styles.filterSelect}
          />
          <SelectInput
            aria-label="Filter by organization"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            options={organizationFilterOptions}
            className={styles.filterSelect}
          />
          <SelectInput
            aria-label="Filter by client"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            options={clientFilterOptions}
            className={styles.filterSelect}
          />
          <SelectInput
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            options={PRIORITY_FILTER_OPTIONS}
            className={styles.filterSelect}
          />
          {hasExtraFilters && (
            <button type="button" className={styles.clearFiltersBtn} onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
        <span className={styles.countMeta}>
          {filtered.length} {filtered.length === 1 ? 'project' : 'projects'}
        </span>
      </div>

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={4} label="Loading projects" />
      ) : filtered.length === 0 ? (
        <div className={styles.emptyWrap}>
          <EmptyState
            icon={FolderKanban}
            title={projects.length ? 'No matching projects' : 'No projects yet'}
            description={
              projects.length
                ? 'Try changing the status filter or search query.'
                : 'Create your first project to organize work, deadlines, and team tasks.'
            }
            action={
              !isEmployeeRole && !projects.length ? (
                <Button icon={Plus} onClick={openCreate}>
                  New project
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((project) => {
            const members = resolveProjectMemberIds(project)
              .map((id) => employeeById[id])
              .filter(Boolean)
            const tStats = taskStatsByProject.get(project.id)
            const progress = tStats?.total
              ? Math.round((tStats.done / tStats.total) * 100)
              : Number(project.progress || 0)

            return (
              <article key={project.id} className={styles.card}>
                <div className={styles.cardTop}>
                  <div className={styles.badges}>
                    <Badge tone={statusTone(project.status || 'Active')}>
                      {project.status || 'Active'}
                    </Badge>
                    {project.priority && (
                      <Badge tone={priorityTone(project.priority)}>{project.priority}</Badge>
                    )}
                  </div>
                  {!isEmployeeRole && (
                    <div className={styles.cardActions}>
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
                    onClick={() => !isEmployeeRole && openAssignModal(project)}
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

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete project"
        message={`Delete "${confirmDelete?.name}"? Tasks linked to it will remain unlinked.`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ProjectsPage
