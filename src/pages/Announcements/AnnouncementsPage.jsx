import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronRight, Megaphone, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAnnouncements } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import {
  createAnnouncement,
  deleteAnnouncement,
  updateAnnouncement,
} from '../../services/db/announcementsService.js'
import { formatDate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import AnnouncementModal from '../../components/common/AnnouncementModal/AnnouncementModal.jsx'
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
import phone from '../../styles/phoneList.module.css'
import styles from './AnnouncementsPage.module.css'

const PRIORITY_OPTIONS = [
  { value: 'normal', label: 'Normal', tone: 'info' },
  { value: 'important', label: 'Important', tone: 'warning' },
  { value: 'urgent', label: 'Urgent', tone: 'danger' },
]

const PRIORITY_META = {
  normal: { label: 'Normal', tone: 'info' },
  important: { label: 'Important', tone: 'warning' },
  urgent: { label: 'Urgent', tone: 'danger' },
}

const postedDateOf = (ann) =>
  ann.createdAt ? formatDate(new Date(ann.createdAt).toISOString().slice(0, 10)) : '—'

const emptyForm = () => ({
  title: '',
  message: '',
  priority: 'normal',
  audience: 'all',
})

function AnnouncementsPage() {
  const { user } = useAuth()
  const { employees } = useEmployees()
  const { organizations } = useOrganizations()
  const { announcements, loading, error } = useAnnouncements()

  const [query, setQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [previewItem, setPreviewItem] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  // The open announcement is in the address, so the phone's Back button returns to the list.
  const [searchParams, setSearchParams] = useSearchParams()
  const openedId = searchParams.get('announcement') || ''
  const opened = openedId ? announcements.find((a) => a.id === openedId) || null : null
  const openedMeta = PRIORITY_META[opened?.priority] || PRIORITY_META.normal
  const closeOpened = () => setSearchParams({}, { replace: true })

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Inactive'),
    [employees],
  )

  const audienceOptions = useMemo(() => {
    const opts = [{ value: 'all', label: 'All employees' }]
    const seen = new Set()
    organizations.forEach((org) => {
      if (!org.name) return
      opts.push({ value: `org:${org.id}`, label: org.name })
      seen.add(String(org.name).trim().toLowerCase())
    })
    activeEmployees.forEach((emp) => {
      const name = String(emp.organization || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      opts.push({ value: `name:${key}`, label: name })
    })
    return opts
  }, [organizations, activeEmployees])

  const audienceLabelMap = useMemo(
    () => Object.fromEntries(audienceOptions.map((o) => [o.value, o.label])),
    [audienceOptions],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return announcements.filter((ann) => {
      if (priorityFilter !== 'all' && ann.priority !== priorityFilter) return false
      if (!q) return true
      return [ann.title, ann.message, ann.audienceLabel, ann.createdByName].some((v) =>
        String(v || '').toLowerCase().includes(q),
      )
    })
  }, [announcements, priorityFilter, query])

  const counts = useMemo(() => {
    let important = 0
    let urgent = 0
    announcements.forEach((a) => {
      if (a.priority === 'important') important += 1
      if (a.priority === 'urgent') urgent += 1
    })
    return { all: announcements.length, important, urgent }
  }, [announcements])

  const openCreate = () => {
    setEditingId('')
    setForm(emptyForm())
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (ann) => {
    setEditingId(ann.id)
    setForm({
      title: ann.title || '',
      message: ann.message || '',
      priority: ann.priority || 'normal',
      audience: ann.audience || 'all',
    })
    setFormError('')
    setModalOpen(true)
  }

  const closeModal = () => {
    if (saving) return
    setModalOpen(false)
    setFormError('')
  }

  const handleField = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (formError) setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    const cleanTitle = form.title.trim()
    const cleanMessage = form.message.trim()
    if (!cleanTitle) {
      setFormError('Title is required.')
      return
    }
    if (!cleanMessage) {
      setFormError('Message is required.')
      return
    }

    const authorName =
      employees.find(
        (emp) =>
          user?.email &&
          String(emp.email || '').trim().toLowerCase() === String(user.email).trim().toLowerCase(),
      )?.name ||
      user?.name ||
      'Admin'

    const payload = {
      title: cleanTitle,
      message: cleanMessage,
      priority: form.priority || 'normal',
      audience: form.audience || 'all',
      audienceLabel: audienceLabelMap[form.audience] || 'All employees',
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateAnnouncement(editingId, payload)
        setToast(`Updated "${cleanTitle}".`)
      } else {
        await createAnnouncement({
          ...payload,
          createdByName: authorName,
          createdByEmail: user?.email || '',
        })
        setToast(`Published "${cleanTitle}" to ${payload.audienceLabel.toLowerCase()}.`)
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
      await deleteAnnouncement(confirmDelete.id)
      if (previewItem?.id === confirmDelete.id) setPreviewItem(null)
      setToast(`Deleted "${confirmDelete.title}".`)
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
          placeholder="Search announcements…"
          label="Search announcements"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button
          size="sm"
          icon={Plus}
          onClick={openCreate}
          aria-label="New announcement"
          data-mobile-icon=""
        >
          <span>New announcement</span>
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Filter announcements by priority">
            {[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'important', label: 'Important', count: counts.important },
              { value: 'urgent', label: 'Urgent', count: counts.urgent },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={priorityFilter === tab.value}
                className={`${styles.tab} ${priorityFilter === tab.value ? styles.tabActive : ''}`}
                onClick={() => setPriorityFilter(tab.value)}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && <span className={styles.tabCount}>{tab.count}</span>}
              </button>
            ))}
          </div>

          <span className={styles.countMeta}>
            {filtered.length} {filtered.length === 1 ? 'announcement' : 'announcements'}
          </span>
        </div>

        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={4} label="Loading announcements" />
        ) : filtered.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={Megaphone}
              title={announcements.length ? 'No matching announcements' : 'No announcements yet'}
              description={
                announcements.length
                  ? 'Try clearing your search or switching tabs.'
                  : 'Publish an announcement to notify employees via popup and notifications.'
              }
              action={
                !announcements.length ? (
                  <Button size="sm" icon={Plus} onClick={openCreate}>
                    New announcement
                  </Button>
                ) : (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => {
                      setQuery('')
                      setPriorityFilter('all')
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Announcement</th>
                  <th>Priority</th>
                  <th>Audience</th>
                  <th>Posted</th>
                  <th className={styles.actionsCol} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((ann) => {
                  const meta = PRIORITY_META[ann.priority] || PRIORITY_META.normal
                  const postedDate = postedDateOf(ann)

                  return (
                    <tr
                      key={ann.id}
                      className={styles.rowClickable}
                      onClick={() => setPreviewItem(ann)}
                    >
                      <td>
                        <div className={styles.titleCell}>
                          <span className={styles.annTitle}>{ann.title}</span>
                          {ann.message && <span className={styles.annMessage}>{ann.message}</span>}
                        </div>
                      </td>
                      <td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td>
                        <span className={styles.audienceCell}>
                          <Users size={12} />
                          <span>{ann.audienceLabel || 'All employees'}</span>
                        </span>
                      </td>
                      <td>
                        <div className={styles.postedCell}>
                          <span className={styles.dateText}>
                            <CalendarDays size={12} />
                            <span>{postedDate}</span>
                          </span>
                          <span className={styles.authorText}>{ann.createdByName || 'Admin'}</span>
                        </div>
                      </td>
                      <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => openEdit(ann)}
                            aria-label={`Edit ${ann.title}`}
                            title="Edit announcement"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                            onClick={() => setConfirmDelete(ann)}
                            aria-label={`Delete ${ann.title}`}
                            title="Delete announcement"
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

            {/* Phones: a simple list; tapping an announcement opens it in full. */}
            <div className={phone.list}>
              {filtered.map((ann) => {
                const meta = PRIORITY_META[ann.priority] || PRIORITY_META.normal
                return (
                  <button
                    key={ann.id}
                    type="button"
                    className={phone.row}
                    onClick={() => setSearchParams({ announcement: ann.id })}
                  >
                    <span className={phone.main}>
                      <span className={`${phone.name} ${styles.phoneTitle}`}>{ann.title}</span>
                      <span className={phone.sub}>
                        {ann.audienceLabel || 'All employees'} · {postedDateOf(ann)}
                      </span>
                    </span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editingId ? 'Edit announcement' : 'New announcement'}
        subtitle="Employees will see this as a popup and notification."
        width={500}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={closeModal} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="announcement-form" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Publish announcement'}
            </Button>
          </>
        }
      >
        <form id="announcement-form" onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <FormField label="Title" htmlFor="ann-title" required>
            <TextInput
              id="ann-title"
              name="title"
              placeholder="e.g. Office timing update for Friday"
              value={form.title}
              onChange={handleField}
              disabled={saving}
              autoFocus
            />
          </FormField>

          <div className={styles.formRow}>
            <FormField label="Priority" htmlFor="ann-priority">
              <SelectInput
                id="ann-priority"
                name="priority"
                value={form.priority}
                onChange={handleField}
                options={PRIORITY_OPTIONS}
                disabled={saving}
              />
            </FormField>

            <FormField label="Audience" htmlFor="ann-audience">
              <SelectInput
                id="ann-audience"
                name="audience"
                value={form.audience}
                onChange={handleField}
                options={audienceOptions}
                disabled={saving}
              />
            </FormField>
          </div>

          <FormField label="Message" htmlFor="ann-message" required>
            <TextareaInput
              id="ann-message"
              name="message"
              rows={4}
              placeholder="Write the announcement details for your team…"
              value={form.message}
              onChange={handleField}
              disabled={saving}
            />
          </FormField>

          {formError && (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(opened)}
        onClose={closeOpened}
        title="Announcement"
        width={420}
        mobilePage
        footer={
          <div className={phone.footer}>
            <button
              type="button"
              className={phone.button}
              onClick={() => {
                closeOpened()
                openEdit(opened)
              }}
            >
              <Pencil size={15} />
              Edit
            </button>
            <button
              type="button"
              className={`${phone.button} ${phone.danger}`}
              onClick={() => {
                closeOpened()
                setConfirmDelete(opened)
              }}
            >
              <Trash2 size={15} />
              Delete
            </button>
          </div>
        }
      >
        {opened && (
          <div className={phone.body}>
            <div className={phone.card}>
              <h3 className={phone.title}>{opened.title}</h3>
              <p className={styles.phoneMessage}>{opened.message}</p>
            </div>

            <dl className={`${phone.card} ${phone.facts}`}>
              <div>
                <dt>Priority</dt>
                <dd>
                  <Badge tone={openedMeta.tone}>{openedMeta.label}</Badge>
                </dd>
              </div>
              <div>
                <dt>Audience</dt>
                <dd>{opened.audienceLabel || 'All employees'}</dd>
              </div>
              <div>
                <dt>Posted on</dt>
                <dd>{postedDateOf(opened)}</dd>
              </div>
              <div>
                <dt>Posted by</dt>
                <dd>{opened.createdByName || 'Admin'}</dd>
              </div>
            </dl>
          </div>
        )}
      </Modal>

      <AnnouncementModal announcement={previewItem} onClose={() => setPreviewItem(null)} />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete announcement"
        message={
          confirmDelete
            ? `Delete "${confirmDelete.title}"? Employees will no longer see this announcement.`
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

export default AnnouncementsPage
