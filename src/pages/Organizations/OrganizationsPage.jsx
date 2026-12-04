import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, Building2, Mail, MapPin, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import {
  createOrganization,
  deleteOrganization,
  updateOrganization,
} from '../../services/db/organizationsService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import { isValidEmail } from '../../utils/validators.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { TextareaInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './OrganizationsPage.module.css'

const emptyForm = () => ({
  name: '',
  email: '',
  phone: '',
  location: '',
  notes: '',
})

function OrganizationsPage() {
  const { organizations, loading, error } = useOrganizations()
  const { employees } = useEmployees()

  const [values, setValues] = useState(emptyForm)
  const [editingId, setEditingId] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const clearToast = useCallback(() => setToast(''), [])

  const memberCountByOrg = useMemo(() => {
    const counts = new Map()
    employees.forEach((emp) => {
      if (emp.status === 'Inactive') return
      const key = emp.organizationId || String(emp.organization || '').trim().toLowerCase()
      if (!key) return
      counts.set(key, (counts.get(key) || 0) + 1)
    })
    return counts
  }, [employees])

  const existingNames = useMemo(
    () =>
      new Set(
        organizations
          .filter((org) => org.id !== editingId)
          .map((org) => String(org.name || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    [organizations, editingId],
  )

  const handleChange = (e) => {
    const { name, value } = e.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const resetForm = () => {
    setValues(emptyForm())
    setEditingId('')
    setErrors({})
    setShowForm(false)
  }

  const openCreate = () => {
    setValues(emptyForm())
    setEditingId('')
    setErrors({})
    setShowForm(true)
  }

  const startEdit = (org) => {
    setEditingId(org.id)
    setValues({
      name: org.name || '',
      email: org.email || '',
      phone: org.phone || '',
      location: org.location || '',
      notes: org.notes || '',
    })
    setErrors({})
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = {}
    const trimmedName = values.name.trim()
    if (!trimmedName) {
      nextErrors.name = 'Organization name is required.'
    } else if (existingNames.has(trimmedName.toLowerCase())) {
      nextErrors.name = 'An organization with this name already exists.'
    }
    if (values.email.trim() && !isValidEmail(values.email)) {
      nextErrors.email = 'Enter a valid email address.'
    }

    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors)
      return
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateOrganization(editingId, {
          name: trimmedName,
          email: values.email.trim(),
          phone: values.phone.trim(),
          location: values.location.trim(),
          notes: values.notes.trim(),
        })
        setToast(`Updated ${trimmedName}.`)
      } else {
        await createOrganization(values)
        setToast(`Created organization "${trimmedName}".`)
      }
      resetForm()
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteOrganization(confirmDelete.id)
      if (editingId === confirmDelete.id) resetForm()
      setToast(`Deleted "${confirmDelete.name}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <div className={styles.topbarLead}>
          {showForm && (
            <button
              type="button"
              className={styles.backBtn}
              onClick={resetForm}
              disabled={saving}
              aria-label="Back to organizations"
              title="Back to organizations"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div className={styles.topbarTitle}>
            <h1 className={styles.topbarHeading}>Organizations</h1>
            <p className={styles.topbarSub}>
              Create and manage organizations available when onboarding employees.
            </p>
          </div>
        </div>
      </TopbarActions>

      {!showForm && (
        <TopbarActions>
          <Button icon={Plus} onClick={openCreate}>
            Create organization
          </Button>
        </TopbarActions>
      )}

      <div className={styles.grid}>
        {showForm ? (
        <form onSubmit={handleSubmit} className={styles.formCard} noValidate>
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>
              {editingId ? 'Edit organization' : 'Create organization'}
            </h2>
            <p className={styles.cardSub}>
              Organizations created here appear in the Employee Onboarding dropdown.
            </p>
          </div>

          <div className={styles.rowsStack}>
            <div className={styles.fieldRow}>
              <label htmlFor="org-name" className={styles.rowLabel}>
                Organization name<span className={styles.requiredMark}>*</span>
              </label>
              <div className={styles.rowControlCol}>
                <TextInput
                  id="org-name"
                  name="name"
                  placeholder="e.g. GenLab Studio"
                  value={values.name}
                  onChange={handleChange}
                  invalid={Boolean(errors.name)}
                  disabled={saving}
                />
                {errors.name && <p className={styles.errorText}>{errors.name}</p>}
              </div>
            </div>

            <div className={styles.fieldRow}>
              <label htmlFor="org-location" className={styles.rowLabel}>
                Location
              </label>
              <div className={styles.rowControlCol}>
                <TextInput
                  id="org-location"
                  name="location"
                  placeholder="e.g. Kochi, India"
                  value={values.location}
                  onChange={handleChange}
                  disabled={saving}
                />
              </div>
            </div>

            <div className={styles.fieldRow}>
              <label htmlFor="org-email" className={styles.rowLabel}>
                Contact email
              </label>
              <div className={styles.rowControlCol}>
                <TextInput
                  id="org-email"
                  name="email"
                  type="email"
                  placeholder="hr@organization.com"
                  value={values.email}
                  onChange={handleChange}
                  invalid={Boolean(errors.email)}
                  disabled={saving}
                />
                {errors.email && <p className={styles.errorText}>{errors.email}</p>}
              </div>
            </div>

            <div className={styles.fieldRow}>
              <label htmlFor="org-phone" className={styles.rowLabel}>
                Phone
              </label>
              <div className={styles.rowControlCol}>
                <TextInput
                  id="org-phone"
                  name="phone"
                  placeholder="+91 98765 43210"
                  value={values.phone}
                  onChange={handleChange}
                  disabled={saving}
                />
              </div>
            </div>

            <div className={styles.fieldRow}>
              <label htmlFor="org-notes" className={styles.rowLabel}>
                Notes
              </label>
              <div className={styles.rowControlCol}>
                <TextareaInput
                  id="org-notes"
                  name="notes"
                  rows={3}
                  placeholder="Branch details, GST / legal entity notes…"
                  value={values.notes}
                  onChange={handleChange}
                  disabled={saving}
                />
              </div>
            </div>
          </div>

          <footer className={styles.formFooter}>
            <Button variant="soft" onClick={resetForm} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" icon={editingId ? Pencil : Plus} disabled={saving}>
              {saving
                ? editingId
                  ? 'Saving…'
                  : 'Creating…'
                : editingId
                  ? 'Save changes'
                  : 'Create organization'}
            </Button>
          </footer>
        </form>
        ) : (
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <div className={styles.headRow}>
              <h2 className={styles.cardTitle}>Available organizations</h2>
              <Badge tone="neutral">{organizations.length}</Badge>
            </div>
            <p className={styles.cardSub}>Active organizations linked to your workspace.</p>
          </div>

          {loading || error ? (
            <DataStatus loading={loading} error={error} rows={3} label="Loading organizations" />
          ) : organizations.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No organizations yet"
              description="Create your first organization to select it during employee onboarding."
              action={
                <Button icon={Plus} onClick={openCreate}>
                  Create organization
                </Button>
              }
            />
          ) : (
            <ul className={styles.list}>
              {organizations.map((org) => {
                const count =
                  memberCountByOrg.get(org.id) ||
                  memberCountByOrg.get(String(org.name || '').trim().toLowerCase()) ||
                  0
                return (
                  <li key={org.id} className={styles.orgItem}>
                    <div className={styles.orgMain}>
                      <div className={styles.orgIcon}>
                        <Building2 size={18} />
                      </div>
                      <div className={styles.orgInfo}>
                        <div className={styles.orgNameRow}>
                          <span className={styles.orgName}>{org.name}</span>
                        </div>
                        <div className={styles.orgMeta}>
                          <span className={styles.metaChip}>
                            <Users size={12} />
                            {count} {count === 1 ? 'employee' : 'employees'}
                          </span>
                          {org.location && (
                            <span className={styles.metaChip}>
                              <MapPin size={12} />
                              {org.location}
                            </span>
                          )}
                          {org.email && (
                            <span className={styles.metaChip}>
                              <Mail size={12} />
                              {org.email}
                            </span>
                          )}
                          {org.phone && (
                            <span className={styles.metaChip}>
                              <Phone size={12} />
                              {org.phone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className={styles.orgActions}>
                      <Button
                        variant="soft"
                        size="sm"
                        icon={Pencil}
                        onClick={() => startEdit(org)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        icon={Trash2}
                        onClick={() => setConfirmDelete(org)}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete organization"
        message={`Delete "${confirmDelete?.name}"? Existing employees already assigned to it will keep their saved name, but it will no longer appear in the onboarding dropdown.`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default OrganizationsPage
