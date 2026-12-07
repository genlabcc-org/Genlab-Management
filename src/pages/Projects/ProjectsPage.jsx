import { useCallback, useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  CheckSquare,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAllTasks, useClients, useProjects } from '../../hooks/useCollections.js'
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

const STATUS_TABS = ['All', 'Active', 'Planning', 'On hold', 'Completed']
const STATUS_OPTIONS = ['Planning', 'Active', 'On hold', 'Completed']
const PRIORITY_OPTIONS = ['High', 'Medium', 'Low']

const statusTone = (status) => {
  if (status === 'Active') return 'success'
  if (status === 'Planning') return 'info'
  if (status === 'On hold') return 'warning'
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
  startDate: '',
  dueDate: '',
  progress: '0',
  description: '',
})

function ProjectsPage() {
  const { isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { projects, loading, error } = useProjects()
  const { clients } = useClients()
  const { tasks } = useAllTasks()

  const [statusFilter, setStatusFilter] = useState('All')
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

  const leadOptions = useMemo(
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
      if (!q) return true
      const lead = p.leadId ? employeeById[p.leadId] : null
      return [p.name, p.client, p.description, lead?.name, st].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [projects, statusFilter, query, employeeById])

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
      startDate: project.startDate || '',
      dueDate: project.dueDate || '',
      progress: String(project.progress ?? 0),
      description: project.description || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanName = form.name.trim()
    if (!cleanName) {
      setFormError('Project name is required.')
      return
    }
    const lead = form.leadId ? employeeById[form.leadId] : null
    const progressNum = Math.max(0, Math.min(100, Number(form.progress) || 0))
    const payload = {
      name: cleanName,
      client: form.client.trim(),
      status: form.status,
      priority: form.priority,
      leadId: form.leadId || '',
      leadName: lead?.name || '',
      startDate: form.startDate || '',
      dueDate: form.dueDate || '',
      progress: form.status === 'Completed' ? 100 : progressNum,
      description: form.description.trim(),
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
        <div className={styles.tabs} role="tablist" aria-label="Filter projects by status">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                onClick={() => setStatusFilter(tab)}
              >
                {tab}
              </button>
            )
          })}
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
            const lead = project.leadId ? employeeById[project.leadId] : null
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
                  <div className={styles.lead}>
                    {lead ? (
                      <>
                        <Avatar name={lead.name} src={lead.photoURL} size="sm" viewable={false} />
                        <span className={styles.leadName}>{lead.name}</span>
                      </>
                    ) : (
                      <span className={styles.muted}>Unassigned</span>
                    )}
                  </div>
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

          <FormField label="Progress (%)" htmlFor="proj-progress" hint="Auto-calculated when linked tasks exist">
            <TextInput
              id="proj-progress"
              name="progress"
              type="number"
              min="0"
              max="100"
              value={form.progress}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          <FormField label="Description" htmlFor="proj-desc">
            <TextareaInput
              id="proj-desc"
              name="description"
              rows={3}
              placeholder="Scope, goals, or key deliverables…"
              value={form.description}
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
