import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, Check, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useUsers } from '../../hooks/useCollections.js'
import {
  addAdminUser,
  deleteAdminUser,
  updateUserPermissions,
  updateUserRole,
} from '../../services/db/usersService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import { isValidEmail } from '../../utils/validators.js'
import {
  ACCESS_PRESETS,
  MODULE_GROUPS,
  resolvePermissionIds,
} from '../../constants/permissions.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import Modal from '../../components/common/Modal/Modal.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import styles from './SettingsPage.module.css'

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'employee', label: 'Employee' },
]

function SettingsPage() {
  const { user: currentUser } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError, updateEmployee } = useEmployees()
  const { users, loading: usersLoading, error: usersError } = useUsers()

  const [roleFilter, setRoleFilter] = useState('all') // 'all' | 'admin' | 'employee'
  const [query, setQuery] = useState('')
  const [savingKey, setSavingKey] = useState(null)
  const [selectedUserKey, setSelectedUserKey] = useState(null)
  const [draftPermissions, setDraftPermissions] = useState([])
  const [savingAccess, setSavingAccess] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [adminForm, setAdminForm] = useState({ name: '', email: '' })
  const [adminError, setAdminError] = useState('')
  const [addingAdmin, setAddingAdmin] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  // Merge signed-in accounts (`users`) and directory records (`employees`) by email so
  // every Admin and every Employee appears once with complete profile details.
  const directory = useMemo(() => {
    const byEmail = new Map()
    const list = []

    employees.forEach((emp) => {
      const emailKey = String(emp.email || '').trim().toLowerCase()
      const personalKey = String(emp.personalEmail || '').trim().toLowerCase()
      const entry = {
        key: `emp:${emp.id}`,
        employeeId: emp.id,
        userId: null,
        name: emp.name || 'Employee',
        email: emp.email || emp.personalEmail || '',
        photoURL: emp.photoURL || '',
        accountRole: emp.accessRole === 'admin' ? 'admin' : 'employee',
        code: emp.code || '',
        team: emp.department || '',
        designation: emp.role || '',
        status: emp.status || 'Active',
        permissions: Array.isArray(emp.permissions) ? emp.permissions : null,
        lastLoginAt: 0,
      }
      list.push(entry)
      if (emailKey) byEmail.set(emailKey, entry)
      if (personalKey && !byEmail.has(personalKey)) byEmail.set(personalKey, entry)
    })

    users.forEach((u) => {
      const emailKey = String(u.email || '').trim().toLowerCase()
      const matched = emailKey ? byEmail.get(emailKey) : null
      if (matched) {
        matched.userId = u.id
        matched.lastLoginAt = u.lastLoginAt || matched.lastLoginAt
        if (!matched.photoURL && u.photoURL) matched.photoURL = u.photoURL
        if (u.role === 'admin' || u.role === 'employee') matched.accountRole = u.role
        if (Array.isArray(u.permissions)) matched.permissions = u.permissions
      } else {
        const entry = {
          key: `usr:${u.id}`,
          employeeId: null,
          userId: u.id,
          name: u.name || u.email || 'Admin',
          email: u.email || '',
          photoURL: u.photoURL || '',
          accountRole: u.role === 'employee' ? 'employee' : 'admin',
          code: '',
          team: u.role === 'employee' ? '' : 'Administration',
          designation: u.role === 'employee' ? 'Employee' : 'Admin',
          status: 'Active',
          permissions: Array.isArray(u.permissions) ? u.permissions : null,
          lastLoginAt: u.lastLoginAt || 0,
        }
        list.push(entry)
        if (emailKey) byEmail.set(emailKey, entry)
      }
    })

    return list.sort((a, b) => {
      if (a.accountRole !== b.accountRole) return a.accountRole === 'admin' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }, [employees, users])

  const counts = useMemo(() => {
    const admins = directory.filter((u) => u.accountRole === 'admin').length
    const emps = directory.filter((u) => u.accountRole === 'employee').length
    return { total: directory.length, admins, employees: emps }
  }, [directory])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return directory.filter((item) => {
      if (roleFilter !== 'all' && item.accountRole !== roleFilter) return false
      if (!q) return true
      return [item.name, item.email, item.code, item.team, item.designation].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q),
      )
    })
  }, [directory, roleFilter, query])

  const loading = employeesLoading || usersLoading
  const error = employeesError || usersError
  const currentEmail = String(currentUser?.email || '').trim().toLowerCase()

  const handleRoleChange = async (item, nextRole) => {
    if (!nextRole || nextRole === item.accountRole) return
    setSavingKey(item.key)
    try {
      const updates = []
      if (item.userId) updates.push(updateUserRole(item.userId, nextRole))
      if (item.employeeId) updates.push(updateEmployee(item.employeeId, { accessRole: nextRole }))
      await Promise.all(updates)
      setToast(
        `Changed ${item.name}'s role to ${nextRole === 'admin' ? 'Admin' : 'Employee'}.`,
      )
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
    setSavingKey(null)
  }

  const openAddAdmin = () => {
    setAdminForm({ name: '', email: '' })
    setAdminError('')
    setAddOpen(true)
  }

  const handleAddAdmin = async (e) => {
    e.preventDefault()
    const cleanName = adminForm.name.trim()
    const emailLower = adminForm.email.trim().toLowerCase()
    if (!cleanName) {
      setAdminError('Name is required.')
      return
    }
    if (!emailLower || !isValidEmail(emailLower)) {
      setAdminError('Enter a valid email address.')
      return
    }

    const existing = directory.find((entry) => entry.email.toLowerCase() === emailLower)
    if (existing) {
      setAdminError(
        existing.employeeId
          ? 'This email belongs to an employee. Change their role to Admin in the list.'
          : 'An admin with this email already exists.',
      )
      return
    }

    setAddingAdmin(true)
    setAdminError('')
    try {
      await addAdminUser({ name: cleanName, email: emailLower })
      setToast(`Added ${cleanName} as Admin.`)
      setAddOpen(false)
    } catch (err) {
      setAdminError(dbErrorMessage(err))
    } finally {
      setAddingAdmin(false)
    }
  }

  const handleDeleteAdmin = async () => {
    if (!confirmDelete?.userId) return
    try {
      await deleteAdminUser(confirmDelete.userId)
      if (selectedUserKey === confirmDelete.key) setSelectedUserKey(null)
      setToast(`Removed admin access for ${confirmDelete.name}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const selectedUser = useMemo(
    () => (selectedUserKey ? directory.find((item) => item.key === selectedUserKey) || null : null),
    [selectedUserKey, directory],
  )

  const openAccessPanel = (item) => {
    setSelectedUserKey(item.key)
    setDraftPermissions(resolvePermissionIds(item.permissions, item.accountRole))
  }

  const closeAccessPanel = () => {
    if (savingAccess) return
    setSelectedUserKey(null)
  }

  const togglePermission = (id) => {
    setDraftPermissions((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleGroup = (group) => {
    const groupIds = group.items.map((i) => i.id)
    setDraftPermissions((prev) => {
      const allSelected = groupIds.every((id) => prev.includes(id))
      if (allSelected) return prev.filter((id) => !groupIds.includes(id))
      return [...new Set([...prev, ...groupIds])]
    })
  }

  const handleSaveAccess = async () => {
    if (!selectedUser) return
    setSavingAccess(true)
    try {
      const updates = []
      if (selectedUser.userId) updates.push(updateUserPermissions(selectedUser.userId, draftPermissions))
      if (selectedUser.employeeId) {
        updates.push(updateEmployee(selectedUser.employeeId, { permissions: draftPermissions }))
      }
      await Promise.all(updates)
      setToast(`Updated access permissions for ${selectedUser.name}.`)
      setSelectedUserKey(null)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setSavingAccess(false)
    }
  }

  if (selectedUser) {
    const isEmployeeAccount = selectedUser.accountRole !== 'admin'
    const isSelectedYou =
      (currentUser?.id && selectedUser.userId === currentUser.id) ||
      (currentEmail && selectedUser.email.toLowerCase() === currentEmail)
    const canDeleteSelected = !selectedUser.employeeId && Boolean(selectedUser.userId) && !isSelectedYou
    const draftSet = new Set(draftPermissions)
    return (
      <div className={styles.page}>
        <TopbarActions slot="search">
          <div className={styles.topbarLead}>
            <button
              type="button"
              className={styles.backBtn}
              onClick={closeAccessPanel}
              disabled={savingAccess}
              aria-label="Back to Users & Roles"
              title="Back to Users & Roles"
            >
              <ArrowLeft size={18} />
            </button>
            <div className={styles.topbarTitle}>
              <h1 className={styles.topbarHeading}>{selectedUser.name}</h1>
              <p className={styles.topbarSub}>
                {isEmployeeAccount
                  ? 'This user currently has Employee portal access only.'
                  : 'Choose which modules and pages this admin can access.'}
              </p>
            </div>
          </div>
        </TopbarActions>

        {(!isEmployeeAccount || canDeleteSelected) && (
          <TopbarActions>
            {canDeleteSelected && (
              <Button
                variant="danger"
                icon={Trash2}
                onClick={() => setConfirmDelete(selectedUser)}
                disabled={savingAccess}
              >
                Delete admin
              </Button>
            )}
            {!isEmployeeAccount && (
              <>
                <Button variant="soft" onClick={closeAccessPanel} disabled={savingAccess}>
                  Cancel
                </Button>
                <Button icon={Check} onClick={handleSaveAccess} disabled={savingAccess}>
                  {savingAccess ? 'Saving…' : 'Save access'}
                </Button>
              </>
            )}
          </TopbarActions>
        )}

        <section className={styles.accessHero}>
          <div className={styles.accessPerson}>
            <Avatar name={selectedUser.name} size="md" src={selectedUser.photoURL} />
            <div className={styles.accessPersonMeta}>
              <div className={styles.nameRow}>
                <h2 className={styles.accessName}>{selectedUser.name}</h2>
                {selectedUser.code && <span className={styles.code}>{selectedUser.code}</span>}
                <Badge tone="neutral">
                  {selectedUser.accountRole === 'admin' ? 'Admin' : 'Employee'}
                </Badge>
              </div>
              <p className={styles.email}>
                {selectedUser.email || 'No email'}
                {selectedUser.designation ? ` · ${selectedUser.designation}` : ''}
                {selectedUser.team ? ` · ${selectedUser.team}` : ''}
              </p>
            </div>
          </div>

          {!isEmployeeAccount && (
            <div className={styles.presetRow} role="group" aria-label="Quick access presets">
              {ACCESS_PRESETS.map((preset) => {
                const presetIds = preset.ids()
                const isActive =
                  presetIds.length === draftPermissions.length &&
                  presetIds.every((id) => draftSet.has(id))
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`${styles.presetBtn} ${isActive ? styles.presetBtnActive : ''}`}
                    onClick={() => setDraftPermissions(presetIds)}
                    disabled={savingAccess}
                  >
                    {preset.label}
                  </button>
                )
              })}
              <button
                type="button"
                className={`${styles.presetBtn} ${draftPermissions.length === 0 ? styles.presetBtnActive : ''}`}
                onClick={() => setDraftPermissions([])}
                disabled={savingAccess}
              >
                None
              </button>
            </div>
          )}
        </section>

        {isEmployeeAccount ? (
          <section className={styles.employeeNotice}>
            <span className={styles.employeeNoticeIcon}>
              <ShieldCheck size={20} />
            </span>
            <div className={styles.employeeNoticeBody}>
              <h3 className={styles.employeeNoticeTitle}>
                {selectedUser.name} is an Employee
              </h3>
              <p className={styles.employeeNoticeText}>
                Employees only have access to the Employee Portal. Give Admin access to assign
                specific modules like People (HRM), Finance, or Sales &amp; Clients.
              </p>
            </div>
            <Button
              icon={ShieldCheck}
              disabled={savingKey === selectedUser.key}
              onClick={async () => {
                await handleRoleChange(selectedUser, 'admin')
                setDraftPermissions(resolvePermissionIds(selectedUser.permissions, 'admin'))
              }}
            >
              {savingKey === selectedUser.key ? 'Updating…' : 'Give Admin access'}
            </Button>
          </section>
        ) : (
          <div className={styles.moduleGrid}>
            {MODULE_GROUPS.map((group) => {
              const Icon = group.icon
              const groupIds = group.items.map((i) => i.id)
              const selectedCount = groupIds.filter((id) => draftSet.has(id)).length
              const allSelected = groupIds.length > 0 && selectedCount === groupIds.length
              return (
                <section key={group.id} className={styles.moduleCard}>
                  <div className={styles.moduleHead}>
                    <div className={styles.moduleHeadLeft}>
                      <Icon size={16} className={styles.moduleIcon} />
                      <h3 className={styles.moduleTitle}>{group.label}</h3>
                      <span className={styles.moduleCount}>
                        {selectedCount}/{groupIds.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={allSelected}
                      aria-label={`Toggle all ${group.label} permissions`}
                      className={`${styles.switch} ${allSelected ? styles.switchOn : ''}`}
                      onClick={() => toggleGroup(group)}
                      disabled={savingAccess}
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
                          className={`${styles.permItem} ${checked ? styles.permItemChecked : ''}`}
                          onClick={() => togglePermission(page.id)}
                          disabled={savingAccess}
                        >
                          <span className={styles.permLabel}>{page.label}</span>
                          <span className={`${styles.switch} ${styles.switchSm} ${checked ? styles.switchOn : ''}`}>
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
        )}

        <ConfirmDialog
          open={Boolean(confirmDelete)}
          onClose={() => setConfirmDelete(null)}
          onConfirm={handleDeleteAdmin}
          title="Delete admin"
          message={`Remove ${confirmDelete?.name} (${confirmDelete?.email}) from Admins? They will no longer be able to access the admin portal.`}
          confirmLabel="Delete"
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
        <div className={styles.topbarTitle}>
          <h1 className={styles.topbarHeading}>Settings</h1>
          <p className={styles.topbarSub}>
            Manage users, access roles, and workspace configuration.
          </p>
        </div>
      </TopbarActions>

      <TopbarActions>
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search name, email, or team…"
          label="Search users"
          width={240}
        />
        <Button icon={UserPlus} onClick={openAddAdmin}>
          Add admin
        </Button>
      </TopbarActions>

      <div className={styles.content}>
        <section className={styles.card}>
          <div className={styles.toolbar}>
            <div className={styles.tabs} role="tablist" aria-label="Filter users by role">
              <button
                type="button"
                role="tab"
                aria-selected={roleFilter === 'all'}
                onClick={() => setRoleFilter('all')}
                className={`${styles.tab} ${roleFilter === 'all' ? styles.tabActive : ''}`}
              >
                All ({counts.total})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roleFilter === 'admin'}
                onClick={() => setRoleFilter('admin')}
                className={`${styles.tab} ${roleFilter === 'admin' ? styles.tabActive : ''}`}
              >
                Admins ({counts.admins})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roleFilter === 'employee'}
                onClick={() => setRoleFilter('employee')}
                className={`${styles.tab} ${roleFilter === 'employee' ? styles.tabActive : ''}`}
              >
                Employees ({counts.employees})
              </button>
            </div>
          </div>

          {loading || error ? (
            <DataStatus loading={loading} error={error} label="Loading users" />
          ) : filtered.length === 0 ? (
            <div className={styles.empty}>
              <EmptyState
                icon={Users}
                title="No users found"
                description="Try a different search or role filter."
              />
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Team &amp; Designation</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const isYou =
                      (currentUser?.id && item.userId === currentUser.id) ||
                      (currentEmail && item.email.toLowerCase() === currentEmail)
                    return (
                      <tr key={item.key}>
                        <td>
                          <div className={styles.person}>
                            <Avatar name={item.name} size="sm" src={item.photoURL} />
                            <div className={styles.personText}>
                              <div className={styles.nameRow}>
                                <button
                                  type="button"
                                  onClick={() => openAccessPanel(item)}
                                  className={styles.nameBtn}
                                >
                                  {item.name}
                                </button>
                                {item.code && <span className={styles.code}>{item.code}</span>}
                                {isYou && <span className={styles.youPill}>You</span>}
                              </div>
                              <p className={styles.email}>{item.email || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td>
                          <SelectInput
                            aria-label={`Role for ${item.name}`}
                            name={`role-${item.key}`}
                            value={item.accountRole}
                            options={ROLE_OPTIONS}
                            disabled={isYou || savingKey === item.key}
                            onChange={(e) => handleRoleChange(item, e.target.value)}
                            className={styles.roleSelect}
                          />
                        </td>
                        <td className={styles.teamCell}>
                          <span className={styles.designation}>
                            {item.designation || '—'}
                          </span>
                          {item.team && <span className={styles.team}>{item.team}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={addOpen}
        onClose={() => !addingAdmin && setAddOpen(false)}
        title="Add admin"
        subtitle="Grant admin portal access to any user, including non-employees"
        width={400}
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setAddOpen(false)} disabled={addingAdmin}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="add-admin-form" disabled={addingAdmin}>
              {addingAdmin ? 'Adding…' : 'Add admin'}
            </Button>
          </>
        }
      >
        <form id="add-admin-form" onSubmit={handleAddAdmin} className={styles.modalForm} noValidate>
          <FormField label="Full name" htmlFor="admin-name" required>
            <TextInput
              id="admin-name"
              placeholder="e.g. Alex Thomas"
              value={adminForm.name}
              onChange={(e) => {
                setAdminForm((prev) => ({ ...prev, name: e.target.value }))
                if (adminError) setAdminError('')
              }}
              disabled={addingAdmin}
            />
          </FormField>

          <FormField
            label="Email address"
            htmlFor="admin-email"
            hint="They can sign in via Admin login with this email."
            required
          >
            <TextInput
              id="admin-email"
              type="email"
              placeholder="alex@example.com"
              value={adminForm.email}
              onChange={(e) => {
                setAdminForm((prev) => ({ ...prev, email: e.target.value }))
                if (adminError) setAdminError('')
              }}
              disabled={addingAdmin}
            />
          </FormField>

          {adminError && <p className={styles.modalError}>{adminError}</p>}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDeleteAdmin}
        title="Delete admin"
        message={`Remove ${confirmDelete?.name} (${confirmDelete?.email}) from Admins? They will no longer be able to access the admin portal.`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default SettingsPage
