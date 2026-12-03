import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ScanFace, Search, ShieldCheck, User, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useUsers } from '../../hooks/useCollections.js'
import { updateUserRole } from '../../services/db/usersService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import { statusTone } from '../../constants/employees.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import styles from './SettingsPage.module.css'

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'employee', label: 'Employee' },
]

const SETTINGS_MENU = [
  { id: 'users-access', label: 'Users & Access', icon: ShieldCheck },
  { id: 'general', label: 'General', icon: Building2 },
  { id: 'biometric', label: 'Biometric Device', icon: ScanFace },
]

function formatLastSeen(ms) {
  if (!ms) return 'Not signed in yet'
  return new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function SettingsPage() {
  const { user: currentUser } = useAuth()
  const { employees, loading: employeesLoading, error: employeesError, updateEmployee } = useEmployees()
  const { users, loading: usersLoading, error: usersError } = useUsers()

  const [activeSection, setActiveSection] = useState('users-access')
  const [roleFilter, setRoleFilter] = useState('all') // 'all' | 'admin' | 'employee'
  const [query, setQuery] = useState('')
  const [savingKey, setSavingKey] = useState(null)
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

  return (
    <div className={styles.page}>
      <PageHeader
        title="Settings"
        subtitle="Manage users, access roles, and workspace configuration."
      />

      <div className={styles.layout}>
        <nav className={styles.subSidebar} aria-label="Settings menu">
          <ul className={styles.subMenu}>
            {SETTINGS_MENU.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => setActiveSection(id)}
                    className={`${styles.subItem} ${active ? styles.subItemActive : ''}`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon size={17} />
                    <span>{label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className={styles.content}>
          {activeSection === 'users-access' && (
            <>
              <section className={styles.stats} aria-label="User summary">
                <article className={styles.statCard}>
                  <span className={styles.statIcon}>
                    <Users size={18} />
                  </span>
                  <div>
                    <p className={styles.statValue}>{counts.total}</p>
                    <p className={styles.statLabel}>Total users</p>
                  </div>
                </article>
                <article className={styles.statCard}>
                  <span className={styles.statIcon}>
                    <ShieldCheck size={18} />
                  </span>
                  <div>
                    <p className={styles.statValue}>{counts.admins}</p>
                    <p className={styles.statLabel}>Admins</p>
                  </div>
                </article>
                <article className={styles.statCard}>
                  <span className={styles.statIcon}>
                    <User size={18} />
                  </span>
                  <div>
                    <p className={styles.statValue}>{counts.employees}</p>
                    <p className={styles.statLabel}>Employees</p>
                  </div>
                </article>
              </section>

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

                  <label className={styles.search}>
                    <Search size={15} className={styles.searchIcon} />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search name, email, or team…"
                      className={styles.searchInput}
                    />
                  </label>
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
                          <th>Status</th>
                          <th>Last sign-in</th>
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
                                      {item.employeeId ? (
                                        <Link
                                          to={`/employees/${item.employeeId}`}
                                          className={styles.nameLink}
                                        >
                                          {item.name}
                                        </Link>
                                      ) : (
                                        <span className={styles.name}>{item.name}</span>
                                      )}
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
                              <td>
                                <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                              </td>
                              <td className={styles.muted}>{formatLastSeen(item.lastLoginAt)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {activeSection === 'general' && (
            <section className={styles.card}>
              <h2 className={styles.sectionTitle}>Workspace</h2>
              <dl className={styles.metaList}>
                <div className={styles.metaRow}>
                  <dt>Organization</dt>
                  <dd>GenLab Management</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Signed in as</dt>
                  <dd>{currentUser?.email || '—'}</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Authentication</dt>
                  <dd>Firebase Auth</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Data store</dt>
                  <dd>Supabase</dd>
                </div>
              </dl>
            </section>
          )}

          {activeSection === 'biometric' && (
            <section className={styles.card}>
              <h2 className={styles.sectionTitle}>Biometric Device</h2>
              <dl className={styles.metaList}>
                <div className={styles.metaRow}>
                  <dt>Terminal</dt>
                  <dd>Hikvision DS-K1T320EFWX (GK0236136)</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Connection mode</dt>
                  <dd>HikCentral Connect Cloud (India)</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Access level</dt>
                  <dd>GenLab Office (All-day Template)</dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      </div>

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default SettingsPage
