import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useUsers } from '../../hooks/useCollections.js'
import { useOpenedId } from '../../hooks/useOpenedId.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { useRoles } from '../../hooks/useRoles.js'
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
  ALL_PERMISSION_IDS,
  MODULE_GROUPS,
  resolvePermissionIds,
  summarizePermissions,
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
import OverflowMenu from '../../components/common/OverflowMenu/OverflowMenu.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import phone from '../../styles/phoneList.module.css'
import styles from './SettingsPage.module.css'

function SettingsPage() {
  const navigate = useNavigate()
  const { user: currentUser } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError } = useEmployees()
  const { users, loading: usersLoading, error: usersError } = useUsers()
  const { organizations } = useOrganizations()
  const { roles: customRoles } = useRoles()

  const [roleFilter, setRoleFilter] = useState('all') // 'all' | 'admin' | 'employee'
  const [query, setQuery] = useState('')
  const [savingKey, setSavingKey] = useState(null)
  const [inspectUserKey, setInspectUserKey] = useOpenedId('user')
  const [addOpen, setAddOpen] = useState(false)
  const [adminForm, setAdminForm] = useState({ name: '', email: '', roleValue: 'admin' })
  const [adminError, setAdminError] = useState('')
  const [addingAdmin, setAddingAdmin] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const roleById = useMemo(
    () => Object.fromEntries(customRoles.map((r) => [r.id, r])),
    [customRoles],
  )
  const orgById = useMemo(
    () => Object.fromEntries(organizations.map((o) => [o.id, o])),
    [organizations],
  )

  const roleOptions = useMemo(
    () => [
      { value: 'admin', label: 'Admin' },
      ...customRoles.map((r) => ({ value: `role:${r.id}`, label: r.name })),
      { value: 'employee', label: 'Employee' },
    ],
    [customRoles],
  )

  const inviteRoleOptions = useMemo(
    () => [
      { value: 'admin', label: 'Admin (Full access)' },
      ...customRoles.map((r) => ({ value: `role:${r.id}`, label: r.name })),
    ],
    [customRoles],
  )

  // Merge signed-in accounts (`users`) and directory records (`employees`) by email so
  // every Admin and every Employee appears once with complete profile details.
  const directory = useMemo(() => {
    const byEmail = new Map()
    const list = []

    employees.forEach((emp) => {
      const emailKey = String(emp.email || '').trim().toLowerCase()
      const entry = {
        key: `emp:${emp.id}`,
        employeeId: emp.id,
        userId: null,
        name: emp.name || 'Employee',
        email: emp.email || emp.personalEmail || '',
        photoURL: emp.photoURL || '',
        accountRole: 'employee',
        customRoleId: '',
        customRoleName: '',
        code: emp.code || '',
        team: emp.department || '',
        designation: emp.role || '',
        status: emp.status || 'Active',
        permissions: null,
        permissionsVersion: 0,
        organizationScope: 'all',
        organizationIds: [],
        lastLoginAt: 0,
      }
      list.push(entry)
      if (emailKey) byEmail.set(emailKey, entry)
    })

    users.forEach((u) => {
      const emailKey = String(u.email || '').trim().toLowerCase()
      const matched = emailKey ? byEmail.get(emailKey) : null
      if (matched) {
        matched.userId = u.id
        matched.lastLoginAt = u.lastLoginAt || matched.lastLoginAt
        if (!matched.photoURL && u.photoURL) matched.photoURL = u.photoURL
        if (u.role === 'admin' || u.role === 'employee') matched.accountRole = u.role
        if (Array.isArray(u.permissions)) {
          matched.permissions = u.permissions
          matched.permissionsVersion = u.permissionsVersion || 0
        }
        if (u.customRoleId) {
          matched.customRoleId = u.customRoleId
          matched.customRoleName = u.customRoleName || ''
        }
        if (u.organizationScope === 'selected') {
          matched.organizationScope = 'selected'
          matched.organizationIds = Array.isArray(u.organizationIds) ? u.organizationIds : []
        }
      } else {
        const entry = {
          key: `usr:${u.id}`,
          employeeId: null,
          userId: u.id,
          name: u.name || u.email || 'Admin',
          email: u.email || '',
          photoURL: u.photoURL || '',
          accountRole: u.role === 'employee' ? 'employee' : 'admin',
          customRoleId: u.customRoleId || '',
          customRoleName: u.customRoleName || '',
          code: '',
          team: u.role === 'employee' ? '' : 'Administration',
          designation: u.role === 'employee' ? 'Employee' : 'Admin',
          status: 'Active',
          permissions: Array.isArray(u.permissions) ? u.permissions : null,
          permissionsVersion: u.permissionsVersion || 0,
          organizationScope: u.organizationScope === 'selected' ? 'selected' : 'all',
          organizationIds:
            u.organizationScope === 'selected' && Array.isArray(u.organizationIds)
              ? u.organizationIds
              : [],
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

  const resolveSelectedRoleValue = useCallback(
    (item) => {
      if (item.accountRole !== 'admin') return 'employee'
      if (item.customRoleId && roleById[item.customRoleId]) {
        return `role:${item.customRoleId}`
      }
      return 'admin'
    },
    [roleById],
  )

  const resolveRoleLabel = useCallback(
    (item) => {
      if (item.accountRole !== 'admin') return 'Employee'
      if (item.customRoleId && roleById[item.customRoleId]) {
        return roleById[item.customRoleId].name
      }
      if (item.customRoleName) return item.customRoleName
      return 'Admin'
    },
    [roleById],
  )

  const summarizeOrgScope = useCallback(
    (item) => {
      if (item.accountRole !== 'admin') return ''
      const linkedRole = item.customRoleId ? roleById[item.customRoleId] : null
      const scope = linkedRole ? linkedRole.organizationScope : item.organizationScope
      const ids = linkedRole ? linkedRole.organizationIds : item.organizationIds
      if (scope !== 'selected') return 'All orgs'
      const names = (ids || []).map((id) => orgById[id]?.name).filter(Boolean)
      return names.length ? names.join(', ') : 'Selected orgs'
    },
    [roleById, orgById],
  )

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
      return [
        item.name,
        item.email,
        item.code,
        item.team,
        item.designation,
        resolveRoleLabel(item),
      ].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q),
      )
    })
  }, [directory, roleFilter, query, resolveRoleLabel])

  const loading = employeesLoading || usersLoading
  const error = employeesError || usersError
  const currentEmail = String(currentUser?.email || '').trim().toLowerCase()

  const handleRoleAssignment = async (item, nextValue) => {
    if (!nextValue || nextValue === resolveSelectedRoleValue(item)) return
    setSavingKey(item.key)
    try {
      const emailLower = String(item.email || '').trim().toLowerCase()
      const resolvedUserId = item.userId || (emailLower ? `admin:${emailLower}` : '')

      if (nextValue === 'employee') {
        await updateUserRole(item, 'employee')
        setToast(`Changed ${item.name}'s role to Employee.`)
      } else if (nextValue === 'admin') {
        if (item.accountRole !== 'admin') {
          await updateUserRole(item, 'admin')
        }
        if (resolvedUserId) {
          await updateUserPermissions(
            { userId: resolvedUserId, name: item.name, email: emailLower },
            [...ALL_PERMISSION_IDS],
            {
              organizationScope: 'all',
              organizationIds: [],
              customRoleId: '',
              customRoleName: '',
            },
          )
        }
        setToast(`Assigned Admin (Full access) to ${item.name}.`)
      } else if (nextValue.startsWith('role:')) {
        const roleId = nextValue.slice(5)
        const roleDoc = roleById[roleId]
        if (!roleDoc) return
        if (item.accountRole !== 'admin') {
          await updateUserRole(item, 'admin')
        }
        if (!resolvedUserId) {
          throw new Error('This employee needs a valid work email before assigning a role.')
        }
        await updateUserPermissions(
          { userId: resolvedUserId, name: item.name, email: emailLower },
          roleDoc.permissions || [],
          {
            organizationScope: roleDoc.organizationScope === 'selected' ? 'selected' : 'all',
            organizationIds:
              roleDoc.organizationScope === 'selected' ? roleDoc.organizationIds || [] : [],
            customRoleId: roleDoc.id,
            customRoleName: roleDoc.name,
          },
        )
        setToast(`Assigned "${roleDoc.name}" role to ${item.name}.`)
      }
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setSavingKey(null)
    }
  }

  const openAddAdmin = () => {
    setAdminForm({ name: '', email: '', roleValue: 'admin' })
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
          ? 'This email belongs to an employee. Assign their role directly in the list.'
          : 'An admin with this email already exists.',
      )
      return
    }

    setAddingAdmin(true)
    setAdminError('')
    try {
      await addAdminUser({ name: cleanName, email: emailLower })
      const invitedId = `admin:${emailLower}`
      if (adminForm.roleValue.startsWith('role:')) {
        const roleDoc = roleById[adminForm.roleValue.slice(5)]
        if (roleDoc) {
          await updateUserPermissions(
            { userId: invitedId, name: cleanName, email: emailLower },
            roleDoc.permissions || [],
            {
              organizationScope: roleDoc.organizationScope === 'selected' ? 'selected' : 'all',
              organizationIds:
                roleDoc.organizationScope === 'selected' ? roleDoc.organizationIds || [] : [],
              customRoleId: roleDoc.id,
              customRoleName: roleDoc.name,
            },
          )
          setToast(`Added ${cleanName} with "${roleDoc.name}" role.`)
        } else {
          setToast(`Added ${cleanName} as Admin.`)
        }
      } else {
        setToast(`Added ${cleanName} as Admin.`)
      }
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
      await deleteAdminUser(confirmDelete)
      if (inspectUserKey === confirmDelete.key) setInspectUserKey('')
      setToast(`Removed admin access for ${confirmDelete.name}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const inspectedUser = useMemo(
    () => (inspectUserKey ? directory.find((item) => item.key === inspectUserKey) || null : null),
    [inspectUserKey, directory],
  )

  const myAccount = users.find((u) => u.id === currentUser?.id)
  const canManage =
    myAccount?.role === 'admin' &&
    resolvePermissionIds(myAccount.permissions, myAccount.role).includes('admin-users-role')
  if (!loading && !error && !canManage) {
    return <div className={styles.page}>You do not have access to Users.</div>
  }

  const inspectedPermSet = inspectedUser
    ? new Set(
        resolvePermissionIds(
          inspectedUser.permissions,
          inspectedUser.accountRole,
          inspectedUser.permissionsVersion,
        ),
      )
    : null

  const isCurrentUser = (item) =>
    Boolean(
      (currentUser?.id && item.userId === currentUser.id) ||
        (currentEmail && item.email.toLowerCase() === currentEmail),
    )
  const canRemove = (item) => !item.employeeId && Boolean(item.userId) && !isCurrentUser(item)

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search name, email, role, or team…"
          label="Search users"
          width={240}
        />
      </TopbarActions>

      <TopbarActions>
        <Button
          variant="soft"
          size="sm"
          icon={ShieldCheck}
          onClick={() => navigate('/roles')}
          className={styles.barBtn}
        >
          Manage roles
        </Button>
        <Button
          size="sm"
          icon={UserPlus}
          onClick={openAddAdmin}
          aria-label="Add admin"
          data-mobile-icon=""
        >
          <span>Add admin</span>
        </Button>
        <OverflowMenu
          items={[{ label: 'Manage roles', icon: ShieldCheck, onClick: () => navigate('/roles') }]}
        />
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
              <table className={`${styles.table} ${phone.hideTable}`}>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Access</th>
                    <th>Team &amp; Designation</th>
                    <th className={styles.actionsCol} />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const isYou = isCurrentUser(item)
                    const canDelete = canRemove(item)
                    const currentRoleVal = resolveSelectedRoleValue(item)
                    const orgLabel = summarizeOrgScope(item)
                    const permSummary = summarizePermissions(item.permissions, item.accountRole)
                    return (
                      <tr key={item.key}>
                        <td className={styles.personCell}>
                          <div className={styles.person}>
                            <Avatar name={item.name} size="sm" src={item.photoURL} />
                            <div className={styles.personText}>
                              <div className={styles.nameRow}>
                                <button
                                  type="button"
                                  onClick={() => setInspectUserKey(item.key)}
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
                            value={currentRoleVal}
                            options={roleOptions}
                            disabled={isYou || savingKey === item.key}
                            onChange={(e) => handleRoleAssignment(item, e.target.value)}
                            className={styles.roleSelect}
                          />
                        </td>
                        <td>
                          <div className={styles.accessSummaryCell}>
                            <span className={styles.accessSummaryText}>{permSummary}</span>
                            {orgLabel && <span className={styles.accessOrgText}>{orgLabel}</span>}
                          </div>
                        </td>
                        <td className={styles.teamCell}>
                          <span className={styles.designation}>{item.designation || '—'}</span>
                          {item.team && <span className={styles.team}>{item.team}</span>}
                        </td>
                        <td className={styles.actionsCol}>
                          {canDelete && (
                            <button
                              type="button"
                              className={styles.deleteIconBtn}
                              onClick={() => setConfirmDelete(item)}
                              aria-label={`Delete ${item.name}`}
                              title="Remove admin"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              {/* Phones: a simple list; tapping a user opens their details. */}
              <div className={phone.list}>
                {filtered.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={phone.row}
                    onClick={() => setInspectUserKey(item.key)}
                  >
                    <Avatar name={item.name} src={item.photoURL} viewable={false} />
                    <span className={phone.main}>
                      <span className={phone.name}>
                        {item.name}
                        {isCurrentUser(item) ? ' (You)' : ''}
                      </span>
                      <span className={phone.sub}>
                        {[item.code, item.designation].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Badge tone={item.accountRole === 'admin' ? 'success' : 'neutral'}>
                      {resolveRoleLabel(item)}
                    </Badge>
                    <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(inspectedUser)}
        onClose={() => setInspectUserKey('')}
        title={inspectedUser?.name || 'User access'}
        subtitle={inspectedUser?.email || ''}
        width={520}
        mobilePage
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setInspectUserKey('')}
              className={styles.wideOnly}
            >
              Close
            </Button>
            {inspectedUser && canRemove(inspectedUser) && (
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                className={`${styles.phoneOnly} ${styles.footerBtn}`}
                onClick={() => {
                  setInspectUserKey('')
                  setConfirmDelete(inspectedUser)
                }}
              >
                Remove admin
              </Button>
            )}
            <Button
              size="sm"
              icon={ShieldCheck}
              onClick={() => navigate('/roles')}
              className={styles.footerBtn}
            >
              Manage roles
            </Button>
          </>
        }
      >
        {inspectedUser && (
          <div className={styles.inspectBody}>
            <div className={`${phone.card} ${phone.top} ${styles.phoneOnly}`}>
              <Avatar
                name={inspectedUser.name}
                src={inspectedUser.photoURL}
                size="lg"
                viewable={false}
              />
              <div className={phone.main}>
                <span className={phone.name}>{inspectedUser.designation || 'No designation'}</span>
                <span className={phone.sub}>
                  {[inspectedUser.code, inspectedUser.team].filter(Boolean).join(' · ')}
                </span>
              </div>
            </div>
            <div className={`${phone.card} ${styles.phoneOnly}`}>
              <FormField
                label="Role"
                htmlFor="inspect-role"
                hint={
                  isCurrentUser(inspectedUser)
                    ? 'You cannot change your own role.'
                    : 'Changes are saved as soon as you choose.'
                }
              >
                <SelectInput
                  id="inspect-role"
                  value={resolveSelectedRoleValue(inspectedUser)}
                  options={roleOptions}
                  disabled={isCurrentUser(inspectedUser) || savingKey === inspectedUser.key}
                  onChange={(e) => handleRoleAssignment(inspectedUser, e.target.value)}
                  className={styles.inspectRole}
                />
              </FormField>
            </div>
            <div className={styles.inspectMeta}>
              <div className={`${styles.inspectItem} ${styles.wideOnly}`}>
                <span className={styles.inspectLabel}>Assigned role</span>
                <Badge tone="neutral">{resolveRoleLabel(inspectedUser)}</Badge>
              </div>
              {inspectedUser.accountRole === 'admin' && (
                <div className={styles.inspectItem}>
                  <span className={styles.inspectLabel}>Organizations</span>
                  <span className={styles.inspectVal}>{summarizeOrgScope(inspectedUser)}</span>
                </div>
              )}
            </div>

            {inspectedUser.accountRole !== 'admin' ? (
              <p className={styles.inspectNote}>
                Employee portal access only. Assign a role to grant admin module access.
              </p>
            ) : (
              <div className={styles.inspectModules}>
                {MODULE_GROUPS.map((group) => {
                  const enabledPages = group.items.filter((p) => inspectedPermSet?.has(p.id))
                  if (enabledPages.length === 0) return null
                  return (
                    <div key={group.id} className={styles.inspectGroup}>
                      <span className={styles.inspectGroupTitle}>{group.label}</span>
                      <div className={styles.inspectChips}>
                        {enabledPages.map((p) => (
                          <span key={p.id} className={styles.inspectChip}>
                            {p.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => !addingAdmin && setAddOpen(false)}
        title="Add admin"
        subtitle="Grant admin portal access to any user, including non-employees"
        width={420}
        footer={
          <>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setAddOpen(false)}
              disabled={addingAdmin}
            >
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

          <FormField label="Role" htmlFor="admin-role">
            <SelectInput
              id="admin-role"
              name="roleValue"
              value={adminForm.roleValue}
              options={inviteRoleOptions}
              onChange={(e) => setAdminForm((prev) => ({ ...prev, roleValue: e.target.value }))}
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
