import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, ChevronDown, ChevronRight, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { useRoles } from '../../hooks/useRoles.js'
import { useUsers } from '../../hooks/useCollections.js'
import { createRole, deleteRole, updateRole } from '../../services/db/rolesService.js'
import { updateUserPermissions } from '../../services/db/usersService.js'
import {
  ALL_PERMISSION_IDS,
  MODULE_GROUPS,
  resolvePermissionIds,
  summarizePermissions,
} from '../../constants/permissions.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { FormField, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import phone from '../../styles/phoneList.module.css'
import styles from './RolesPage.module.css'

const emptyDraft = () => ({
  name: '',
  permissions: ['home-dashboard'],
  organizationScope: 'all',
  organizationIds: [],
})

function RolesPage() {
  const { user: currentUser } = useAuth()
  const { organizations } = useOrganizations()
  const { roles, loading, error } = useRoles()
  const { users, loading: usersLoading } = useUsers()

  const [query, setQuery] = useState('')
  // The role being viewed (?view=) or edited (?edit=) is in the address, so the phone's Back button
  // closes it.
  const [searchParams, setSearchParams] = useSearchParams()
  const viewedId = searchParams.get('view') || ''
  const viewed = viewedId ? roles.find((r) => r.id === viewedId) || null : null
  const viewRole = (role) => setSearchParams({ view: role.id })
  const closeView = () => setSearchParams({}, { replace: true })
  const [editorReady, setEditorReady] = useState(false)
  const editorOpen = editorReady && searchParams.has('edit')
  const openEditor = (id) => {
    setEditorReady(true)
    setOpenModules([])
    setSearchParams({ edit: id })
  }
  const hideEditor = () => {
    setEditorReady(false)
    closeView()
  }
  const [openModules, setOpenModules] = useState([]) // phones: modules unfolded in the editor
  const toggleModule = (id) =>
    setOpenModules((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]))
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState(emptyDraft)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const myAccount = users.find((u) => u.id === currentUser?.id)
  const myPerms = myAccount ? resolvePermissionIds(myAccount.permissions, myAccount.role) : []
  const canManage =
    myAccount?.role === 'admin' &&
    (myPerms.includes('admin-roles') || myPerms.includes('admin-users-role'))

  const orgById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const orgLabel = (role) =>
    role.organizationScope === 'selected'
      ? (role.organizationIds || [])
          .map((id) => orgById[id]?.name)
          .filter(Boolean)
          .join(', ') || 'No organization selected'
      : 'All organizations'

  const filteredRoles = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return roles
    return roles.filter((role) =>
      [role.name, summarizePermissions(role.permissions, 'admin')].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q),
      ),
    )
  }, [roles, query])

  const openCreate = () => {
    setEditingId('')
    setDraft(emptyDraft())
    setFormError('')
    openEditor('new')
  }

  const openEdit = (role) => {
    setEditingId(role.id)
    setDraft({
      name: role.name || '',
      permissions: Array.isArray(role.permissions) ? [...role.permissions] : [],
      organizationScope: role.organizationScope === 'selected' ? 'selected' : 'all',
      organizationIds: Array.isArray(role.organizationIds) ? [...role.organizationIds] : [],
    })
    setFormError('')
    openEditor(role.id)
  }

  const closeEditor = () => {
    if (saving) return
    hideEditor()
    setEditingId('')
    setFormError('')
  }

  const togglePermission = (id) => {
    setDraft((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(id)
        ? prev.permissions.filter((item) => item !== id)
        : [...prev.permissions, id],
    }))
  }

  const toggleGroup = (group) => {
    const groupIds = group.items.map((i) => i.id)
    setDraft((prev) => {
      const allSelected = groupIds.every((id) => prev.permissions.includes(id))
      return {
        ...prev,
        permissions: allSelected
          ? prev.permissions.filter((id) => !groupIds.includes(id))
          : [...new Set([...prev.permissions, ...groupIds])],
      }
    })
  }

  const toggleOrganization = (orgId) => {
    setDraft((prev) => ({
      ...prev,
      organizationIds: prev.organizationIds.includes(orgId)
        ? prev.organizationIds.filter((id) => id !== orgId)
        : [...prev.organizationIds, orgId],
    }))
    if (formError) setFormError('')
  }

  const handleSave = async (e) => {
    e?.preventDefault?.()
    const cleanName = draft.name.trim()
    if (!cleanName) {
      setFormError('Role name is required.')
      return
    }
    const duplicate = roles.find(
      (r) => r.id !== editingId && r.name.toLowerCase() === cleanName.toLowerCase(),
    )
    if (duplicate) {
      setFormError(`A role named "${duplicate.name}" already exists.`)
      return
    }
    if (draft.permissions.length === 0) {
      setFormError('Select at least one page permission for this role.')
      return
    }
    if (draft.organizationScope === 'selected' && draft.organizationIds.length === 0) {
      setFormError('Select at least one organization for this role.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      const orgPayload = {
        organizationScope: draft.organizationScope,
        organizationIds: draft.organizationScope === 'selected' ? draft.organizationIds : [],
      }
      if (editingId) {
        await updateRole(editingId, {
          name: cleanName,
          permissions: draft.permissions,
          ...orgPayload,
        })
        // Sync updated role permissions and org scope to every user assigned to this role.
        const assignedUsers = users.filter(
          (u) => u.role === 'admin' && u.customRoleId === editingId,
        )
        await Promise.allSettled(
          assignedUsers.map((u) =>
            updateUserPermissions(
              { userId: u.id, name: u.name || u.email || 'Admin', email: u.email || '' },
              draft.permissions,
              {
                ...orgPayload,
                customRoleId: editingId,
                customRoleName: cleanName,
              },
            ),
          ),
        )
        setToast(
          assignedUsers.length > 0
            ? `Updated role "${cleanName}" and synced ${assignedUsers.length} ${assignedUsers.length === 1 ? 'user' : 'users'}.`
            : `Updated role "${cleanName}".`,
        )
      } else {
        await createRole({
          name: cleanName,
          permissions: draft.permissions,
          ...orgPayload,
          createdByName: currentUser?.name || currentUser?.email || 'Admin',
          createdByEmail: currentUser?.email || '',
        })
        setToast(`Created role "${cleanName}".`)
      }
      hideEditor()
      setEditingId('')
    } catch (err) {
      setFormError(dbErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await deleteRole(confirmDelete.id, confirmDelete.name)
      if (editingId === confirmDelete.id) {
        hideEditor()
        setEditingId('')
      }
      setToast(`Deleted role "${confirmDelete.name}".`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  if (!loading && !usersLoading && !error && !canManage) {
    return <div className={styles.page}>You do not have access to Roles.</div>
  }

  if (editorOpen) {
    const draftSet = new Set(draft.permissions)
    return (
      <div className={styles.page}>
        <TopbarActions>
          <Button
            variant="soft"
            size="sm"
            icon={ArrowLeft}
            onClick={closeEditor}
            disabled={saving}
            className={styles.barBtn}
            data-mobile-icon=""
          >
            Back
          </Button>
          {editingId && (
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              onClick={() => {
                const target = roles.find((r) => r.id === editingId)
                if (target) setConfirmDelete(target)
              }}
              disabled={saving}
              className={styles.barBtn}
            >
              Delete
            </Button>
          )}
          <Button
            size="sm"
            icon={Check}
            onClick={handleSave}
            disabled={saving}
            className={styles.barBtn}
          >
            {saving ? 'Saving…' : editingId ? 'Save role' : 'Create role'}
          </Button>
        </TopbarActions>

        <form onSubmit={handleSave} className={styles.editorStack} noValidate>
          <section className={styles.detailsCard}>
            <div className={styles.nameFieldWrap}>
              <FormField label="Role name" htmlFor="role-name" required>
                <TextInput
                  id="role-name"
                  placeholder="e.g. HR Manager, Finance Lead, Project Lead"
                  value={draft.name}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, name: e.target.value }))
                    if (formError) setFormError('')
                  }}
                  disabled={saving}
                  autoFocus
                />
              </FormField>
            </div>

            <div className={styles.orgAccessSection}>
              <div className={styles.orgAccessHead}>
                <span className={styles.orgAccessLabel}>Organization access</span>
                <div className={styles.scopeTabs} role="tablist" aria-label="Organization access scope">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={draft.organizationScope === 'all'}
                    className={`${styles.scopeTab} ${draft.organizationScope === 'all' ? styles.scopeTabActive : ''}`}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, organizationScope: 'all' }))
                      if (formError) setFormError('')
                    }}
                    disabled={saving}
                  >
                    All organizations
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={draft.organizationScope === 'selected'}
                    className={`${styles.scopeTab} ${draft.organizationScope === 'selected' ? styles.scopeTabActive : ''}`}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, organizationScope: 'selected' }))
                      if (formError) setFormError('')
                    }}
                    disabled={saving}
                  >
                    Selected only
                  </button>
                </div>
              </div>

              {draft.organizationScope === 'selected' && (
                <div className={styles.orgChips} role="group" aria-label="Select organizations">
                  {organizations.length === 0 ? (
                    <span className={styles.muted}>No organizations created yet.</span>
                  ) : (
                    organizations.map((org) => {
                      const selected = draft.organizationIds.includes(org.id)
                      return (
                        <button
                          key={org.id}
                          type="button"
                          aria-pressed={selected}
                          className={`${styles.orgChip} ${selected ? styles.orgChipActive : ''}`}
                          onClick={() => toggleOrganization(org.id)}
                          disabled={saving}
                        >
                          {selected && (
                            <Check size={12} aria-hidden="true" className={styles.orgCheck} />
                          )}
                          <span>{org.name}</span>
                          <span
                            className={`${styles.switch} ${styles.switchSm} ${styles.orgSwitch} ${selected ? styles.switchOn : ''}`}
                            aria-hidden="true"
                          >
                            <span className={styles.switchThumb} />
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
              )}
            </div>

            {formError && <p className={styles.formError}>{formError}</p>}
          </section>

          <div className={styles.moduleGrid}>
            {MODULE_GROUPS.map((group) => {
              const Icon = group.icon
              const groupIds = group.items.map((i) => i.id)
              const selectedCount = groupIds.filter((id) => draftSet.has(id)).length
              const allSelected = groupIds.length > 0 && selectedCount === groupIds.length
              const isOpen = openModules.includes(group.id)

              return (
                <section
                  key={group.id}
                  className={`${styles.moduleCard} ${isOpen ? styles.moduleOpen : ''}`}
                >
                  <div className={styles.moduleHead}>
                    <button
                      type="button"
                      className={styles.moduleHeadLeft}
                      aria-expanded={isOpen}
                      onClick={() => toggleModule(group.id)}
                    >
                      <Icon size={16} className={styles.moduleIcon} />
                      <h3 className={styles.moduleTitle}>{group.label}</h3>
                      <span className={styles.moduleCount}>
                        {selectedCount}/{groupIds.length}
                      </span>
                      <ChevronDown size={16} aria-hidden="true" className={styles.moduleChevron} />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={allSelected}
                      aria-label={`Toggle all ${group.label} permissions`}
                      className={`${styles.switch} ${allSelected ? styles.switchOn : ''}`}
                      onClick={() => toggleGroup(group)}
                      disabled={saving}
                    >
                      <span className={styles.switchThumb} />
                    </button>
                  </div>

                  <div className={styles.moduleItems}>
                    {group.items.map((page) => {
                      const checked = draftSet.has(page.id)
                      return (
                        <button
                          key={page.id}
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          className={`${styles.pageRow} ${checked ? styles.pageRowOn : ''}`}
                          onClick={() => togglePermission(page.id)}
                          disabled={saving}
                        >
                          <span className={styles.pageLabel}>{page.label}</span>
                          <span
                            className={`${styles.switch} ${styles.switchSm} ${checked ? styles.switchOn : ''}`}
                            aria-hidden="true"
                          >
                            <span className={styles.switchThumb} />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>

          {/* Phones: the top bar's buttons, always within reach at the bottom. */}
          <div className={styles.phoneBar}>
            {formError && <p className={styles.formError}>{formError}</p>}
            <div className={phone.footer}>
              <button type="button" className={phone.button} onClick={closeEditor} disabled={saving}>
                Cancel
              </button>
              {editingId && (
                <button
                  type="button"
                  className={`${phone.button} ${phone.danger}`}
                  onClick={() => {
                    const target = roles.find((r) => r.id === editingId)
                    if (target) setConfirmDelete(target)
                  }}
                  disabled={saving}
                >
                  Delete
                </button>
              )}
              <button
                type="submit"
                className={`${phone.button} ${phone.primary}`}
                disabled={saving}
              >
                {saving ? 'Saving…' : editingId ? 'Save role' : 'Create role'}
              </button>
            </div>
          </div>
        </form>

        <ConfirmDialog
          open={Boolean(confirmDelete)}
          onClose={() => setConfirmDelete(null)}
          onConfirm={handleDelete}
          title="Delete role"
          message={`Delete the "${confirmDelete?.name}" role? Existing users will keep their current permissions.`}
          confirmLabel="Delete role"
          variant="danger"
          icon={Trash2}
        />
        <Toast message={toast} onClose={clearToast} />
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search roles…"
          label="Search roles"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button
          size="sm"
          icon={Plus}
          onClick={openCreate}
          aria-label="Create role"
          data-mobile-icon=""
        >
          <span>Create role</span>
        </Button>
      </TopbarActions>

      <section className={styles.card}>
        {loading || error ? (
          <DataStatus loading={loading} error={error} rows={4} label="Loading roles" />
        ) : filteredRoles.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={ShieldCheck}
              title={roles.length ? 'No matching roles' : 'No custom roles yet'}
              description={
                roles.length
                  ? 'Try a different search term.'
                  : 'Create reusable role templates with specific module permissions to assign in Users.'
              }
              action={
                !roles.length ? (
                  <Button size="sm" icon={Plus} onClick={openCreate}>
                    Create role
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
                  <th>Role</th>
                  <th>Organizations</th>
                  <th>Access</th>
                  <th>Modules</th>
                  <th className={styles.actionsCol} />
                </tr>
              </thead>
              <tbody>
                {filteredRoles.map((role) => {
                  const permSet = new Set(role.permissions)
                  const enabledModules = MODULE_GROUPS.filter((g) =>
                    g.items.some((i) => permSet.has(i.id)),
                  )
                  const selectedOrgNames =
                    role.organizationScope === 'selected'
                      ? (role.organizationIds || []).map((id) => orgById[id]?.name).filter(Boolean)
                      : []
                  return (
                    <tr
                      key={role.id}
                      className={styles.rowClickable}
                      onClick={() => viewRole(role)}
                    >
                      <td>
                        <span className={styles.roleName}>{role.name}</span>
                      </td>
                      <td>
                        <div className={styles.moduleChips}>
                          {role.organizationScope === 'selected' ? (
                            selectedOrgNames.length > 0 ? (
                              selectedOrgNames.map((name) => (
                                <span key={name} className={styles.moduleChip}>
                                  {name}
                                </span>
                              ))
                            ) : (
                              <span className={styles.muted}>None selected</span>
                            )
                          ) : (
                            <span className={styles.moduleChip}>All organizations</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={styles.accessCell}>
                          <Badge tone="neutral">
                            {summarizePermissions(role.permissions, 'admin')}
                          </Badge>
                          <span className={styles.pageCount}>
                            {role.permissions.length}/{ALL_PERMISSION_IDS.length} pages
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.moduleChips}>
                          {enabledModules.length > 0 ? (
                            enabledModules.map((g) => (
                              <span key={g.id} className={styles.moduleChip}>
                                {g.label}
                              </span>
                            ))
                          ) : (
                            <span className={styles.muted}>None</span>
                          )}
                        </div>
                      </td>
                      <td className={styles.actionsCol} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => openEdit(role)}
                            aria-label={`Edit ${role.name}`}
                            title="Edit role"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                            onClick={() => setConfirmDelete(role)}
                            aria-label={`Delete ${role.name}`}
                            title="Delete role"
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

            {/* Phones: a simple list; tapping a role opens it. */}
            <div className={phone.list}>
              {filteredRoles.map((role) => {
                const permSet = new Set(role.permissions)
                const modules = MODULE_GROUPS.filter((g) => g.items.some((i) => permSet.has(i.id)))
                return (
                  <button
                    key={role.id}
                    type="button"
                    className={phone.row}
                    onClick={() => viewRole(role)}
                  >
                    <span className={styles.phoneIcon}>
                      <ShieldCheck size={17} />
                    </span>
                    <span className={phone.main}>
                      <span className={phone.name}>{role.name}</span>
                      <span className={phone.sub}>
                        {orgLabel(role)} · {role.permissions.length}/{ALL_PERMISSION_IDS.length} pages
                      </span>
                      <span className={phone.sub}>
                        {modules.map((g) => g.label).join(', ') || 'No modules'}
                      </span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(viewed)}
        onClose={closeView}
        title="Role details"
        width={460}
        mobilePage
        footer={
          <div className={phone.footer}>
            <button
              type="button"
              className={`${phone.button} ${phone.danger}`}
              onClick={() => {
                closeView()
                setConfirmDelete(viewed)
              }}
            >
              <Trash2 size={15} />
              Delete
            </button>
            <button
              type="button"
              className={`${phone.button} ${phone.primary}`}
              onClick={() => openEdit(viewed)}
            >
              <Pencil size={15} />
              Edit role
            </button>
          </div>
        }
      >
        {viewed && (
          <div className={phone.body}>
            <div className={`${phone.card} ${phone.top}`}>
              <span className={`${styles.phoneIcon} ${styles.viewIcon}`}>
                <ShieldCheck size={18} />
              </span>
              <h3 className={phone.title}>{viewed.name}</h3>
            </div>
            <dl className={`${phone.card} ${phone.facts}`}>
              <div>
                <dt>Organizations</dt>
                <dd>{orgLabel(viewed)}</dd>
              </div>
              <div>
                <dt>Pages</dt>
                <dd>
                  {viewed.permissions.length} of {ALL_PERMISSION_IDS.length}
                </dd>
              </div>
              <div>
                <dt>People with this role</dt>
                <dd>
                  {users
                    .filter((u) => u.role === 'admin' && u.customRoleId === viewed.id)
                    .map((u) => u.name || u.email)
                    .join(', ') || 'No one yet'}
                </dd>
              </div>
            </dl>
            <div className={`${phone.card} ${styles.viewModules}`}>
              {viewed.permissions.length === 0 && (
                <span className={styles.muted}>This role cannot open any page.</span>
              )}
              {MODULE_GROUPS.map((group) => {
                const pages = group.items.filter((page) => viewed.permissions.includes(page.id))
                if (pages.length === 0) return null
                return (
                  <div key={group.id}>
                    <span className={styles.viewModuleTitle}>
                      {group.label}
                      <span className={styles.moduleCount}>
                        {pages.length}/{group.items.length}
                      </span>
                    </span>
                    <div className={styles.moduleChips}>
                      {pages.map((page) => (
                        <span key={page.id} className={styles.moduleChip}>
                          {page.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete role"
        message={`Delete the "${confirmDelete?.name}" role? Existing users will keep their current permissions.`}
        confirmLabel="Delete role"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default RolesPage
