import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Briefcase, Building2, Eye, GraduationCap, Mail, Pencil, Phone, Plus, Trash2, UserCheck } from 'lucide-react'
import { useCatalogItems, useClients, useProjects } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { deleteClient } from '../../services/db/clientsService.js'
import { groupCatalogItemsByClient, groupProjectsByClient } from '../../utils/clientProjects.js'
import {
  CUSTOMER_TYPES,
  customerTypeMeta,
  normalizeCustomerType,
} from '../Onboarding/customerOnboardingConstants.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { SelectInput } from '../../components/common/FormField/FormField.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import OrganizationBadge from '../../components/common/OrganizationBadge/OrganizationBadge.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import ClientDetailDialog from './ClientDetailDialog.jsx'
import styles from './ClientsPage.module.css'

const TYPE_OPTIONS = [
  { value: 'all', label: 'All types' },
  ...CUSTOMER_TYPES.map(({ value, label }) => ({ value, label })),
]

function clientDisplayName(c) {
  return c.displayName || c.clientName || c.company || c.name || 'Unnamed customer'
}

function clientCompanySubtitle(c) {
  const display = clientDisplayName(c)
  const company = c.companyName || c.company || ''
  if (company && company !== display) return company
  const primary = c.primaryContact
    ? [c.primaryContact.salutation, c.primaryContact.firstName, c.primaryContact.lastName]
        .filter(Boolean)
        .join(' ')
    : c.name || ''
  return primary && primary !== display ? primary : ''
}

function clientPhone(c) {
  if (c.workPhone?.number) return `${c.workPhone.code || '+91'} ${c.workPhone.number}`
  if (c.mobile?.number) return `${c.mobile.code || '+91'} ${c.mobile.number}`
  return c.phone || ''
}

function ClientsPage() {
  const navigate = useNavigate()
  const { clients, loading, error } = useClients()
  const { projects } = useProjects()
  const { items: catalogItems } = useCatalogItems()
  const { organizations } = useOrganizations()

  const [query, setQuery] = useState('')
  const [orgFilter, setOrgFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [selectedClient, setSelectedClient] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const orgById = useMemo(() => {
    const map = new Map()
    organizations.forEach((org) => map.set(org.id, org.name))
    return map
  }, [organizations])

  const resolveOrgName = useCallback(
    (c) => (c.organizationId && orgById.get(c.organizationId)) || c.organization || '',
    [orgById],
  )

  const orgFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All organizations' },
      ...organizations.map((org) => ({ value: org.id, label: org.name })),
      { value: '__unassigned__', label: 'Unassigned' },
    ],
    [organizations],
  )

  const projectsByClient = useMemo(() => groupProjectsByClient(projects), [projects])

  const catalogByClient = useMemo(
    () => groupCatalogItemsByClient(clients, catalogItems),
    [clients, catalogItems],
  )

  const stats = useMemo(() => {
    const counts = { business: 0, individual: 0, edutech: 0 }
    let assigned = 0
    clients.forEach((c) => {
      counts[normalizeCustomerType(c.customerType)] += 1
      if (resolveOrgName(c)) assigned += 1
    })
    return { total: clients.length, ...counts, assigned }
  }, [clients, resolveOrgName])

  const filteredClients = useMemo(() => {
    const q = query.trim().toLowerCase()
    return clients.filter((c) => {
      const cType = normalizeCustomerType(c.customerType)
      if (typeFilter !== 'all' && cType !== typeFilter) return false

      const orgName = resolveOrgName(c)
      if (orgFilter === '__unassigned__' && orgName) return false
      if (orgFilter !== 'all' && orgFilter !== '__unassigned__') {
        const selectedName = orgById.get(orgFilter) || ''
        const matchesId = c.organizationId === orgFilter
        const matchesName =
          selectedName && orgName.trim().toLowerCase() === selectedName.trim().toLowerCase()
        if (!matchesId && !matchesName) return false
      }

      if (!q) return true
      return [
        clientDisplayName(c),
        c.companyName,
        c.company,
        c.name,
        c.email,
        clientPhone(c),
        orgName,
        c.otherDetails?.pan,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [clients, query, orgFilter, typeFilter, resolveOrgName, orgById])

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setPendingDelete(null)
    try {
      await deleteClient(target.id)
      if (selectedClient?.id === target.id) setSelectedClient(null)
      setToast(`Removed “${clientDisplayName(target)}”.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const hasFilters = Boolean(query.trim() || orgFilter !== 'all' || typeFilter !== 'all')

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search customer, org, email or phone"
          label="Search customers"
          width={240}
        />
      </TopbarActions>

      <TopbarActions slot="filters">
        <div className={styles.topbarFilters}>
          <SelectInput
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            options={orgFilterOptions}
            className={styles.topbarSelect}
            aria-label="Filter by organization"
          />
          <SelectInput
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={TYPE_OPTIONS}
            className={styles.topbarSelect}
            aria-label="Filter by customer type"
          />
        </div>
      </TopbarActions>

      <TopbarActions slot="actions">
        <Button size="sm" icon={Plus} onClick={() => navigate('/onboarding/client')}>
          Add customer
        </Button>
      </TopbarActions>

      <PageHeader
        title="Customers"
        subtitle="All onboarded clients, their assigned organizations, and contact details."
      />

      {/* Summary stats */}
      <section className={styles.statsGrid} aria-label="Customer summary">
        <div className={styles.statCard}>
          <span className={styles.statIcon}>
            <Building2 size={18} aria-hidden="true" />
          </span>
          <div>
            <p className={styles.statValue}>{stats.total}</p>
            <p className={styles.statLabel}>Total customers</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconPurple}`}>
            <Briefcase size={18} aria-hidden="true" />
          </span>
          <div>
            <p className={styles.statValue}>{stats.business}</p>
            <p className={styles.statLabel}>Business</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconInfo}`}>
            <UserCheck size={18} aria-hidden="true" />
          </span>
          <div>
            <p className={styles.statValue}>{stats.individual}</p>
            <p className={styles.statLabel}>Individual</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconWarning}`}>
            <GraduationCap size={18} aria-hidden="true" />
          </span>
          <div>
            <p className={styles.statValue}>{stats.edutech}</p>
            <p className={styles.statLabel}>Edutech</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconSuccess}`}>
            <Building2 size={18} aria-hidden="true" />
          </span>
          <div>
            <p className={styles.statValue}>{stats.assigned}</p>
            <p className={styles.statLabel}>Assigned to org</p>
          </div>
        </div>
      </section>

      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={5} label="Loading customers" />
      ) : filteredClients.length === 0 ? (
        <div className={styles.emptyCard}>
          <EmptyState
            icon={Building2}
            title={hasFilters ? 'No matching customers' : 'No customers yet'}
            description={
              hasFilters
                ? 'Try clearing your search or organization filter.'
                : 'Onboard your first customer to assign an organization and manage billing.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery('')
                    setOrgFilter('all')
                    setTypeFilter('all')
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button icon={Plus} onClick={() => navigate('/onboarding/client')}>
                  Add customer
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className={styles.tableCard}>
          <div className={styles.tableCardHead}>
            <div className={styles.tableTitleWrap}>
              <h2 id="clients-table-caption" className={styles.tableTitle}>
                Customer Directory
              </h2>
              <Badge tone="neutral">{filteredClients.length}</Badge>
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="clients-table-caption"
            className={styles.tableWrap}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Organization</th>
                  <th scope="col">Type</th>
                  <th scope="col">Contact</th>
                  <th scope="col">Terms &amp; Currency</th>
                  <th scope="col">Projects</th>
                  <th scope="col" className={styles.actionsHeader}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredClients.map((client) => {
                  const displayName = clientDisplayName(client)
                  const subtitle = clientCompanySubtitle(client)
                  const orgName = resolveOrgName(client)
                  const phone = clientPhone(client)
                  const clientProjects = projectsByClient.get(client.id) || []
                  const clientCatalogItems = catalogByClient.get(client.id) || []
                  const totalProjectCount = clientProjects.length + clientCatalogItems.length
                  const typeMeta = customerTypeMeta(client.customerType)

                  return (
                    <tr
                      key={client.id}
                      className={styles.row}
                      onClick={() => setSelectedClient(client)}
                    >
                      <th scope="row" className={styles.customerCell}>
                        <div className={styles.customerLead}>
                          <Avatar name={displayName} />
                          <div className={styles.customerText}>
                            <p className={styles.customerName}>{displayName}</p>
                            {subtitle && <p className={styles.customerSub}>{subtitle}</p>}
                          </div>
                        </div>
                      </th>

                      <td>
                        <OrganizationBadge
                          organizationId={client.organizationId}
                          organizationName={orgName}
                          organizations={organizations}
                        />
                      </td>

                      <td>
                        <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
                      </td>

                      <td>
                        <div className={styles.contactCol}>
                          {client.email ? (
                            <a
                              href={`mailto:${client.email}`}
                              className={styles.contactLink}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Mail size={12} aria-hidden="true" />
                              {client.email}
                            </a>
                          ) : (
                            <span className={styles.muted}>No email</span>
                          )}
                          {phone && (
                            <span className={styles.contactPhone}>
                              <Phone size={12} aria-hidden="true" />
                              {phone}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className={styles.termsCol}>
                          <span className={styles.termsText}>
                            {client.otherDetails?.paymentTerms || 'Due on Receipt'}
                          </span>
                          <span className={styles.muted}>{client.currency || 'INR'}</span>
                        </div>
                      </td>

                      <td>
                        <Badge tone="neutral">{totalProjectCount}</Badge>
                      </td>

                      <td onClick={(e) => e.stopPropagation()}>
                        <div className={styles.rowActions}>
                          <IconButton
                            icon={Eye}
                            label={`View ${displayName}`}
                            variant="ghost"
                            size={15}
                            onClick={() => setSelectedClient(client)}
                          />
                          <IconButton
                            icon={Pencil}
                            label={`Edit ${displayName}`}
                            variant="ghost"
                            size={15}
                            onClick={() => navigate(`/onboarding/client/${client.id}/edit`)}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Delete ${displayName}`}
                            variant="ghost"
                            size={15}
                            className={styles.deleteBtn}
                            onClick={() => setPendingDelete(client)}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ClientDetailDialog
        client={selectedClient}
        organizationName={selectedClient ? resolveOrgName(selectedClient) : ''}
        organizations={organizations}
        projects={selectedClient ? projectsByClient.get(selectedClient.id) || [] : []}
        catalogItems={selectedClient ? catalogByClient.get(selectedClient.id) || [] : []}
        onClose={() => setSelectedClient(null)}
        onEdit={(c) => navigate(`/onboarding/client/${c.id}/edit`)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete customer"
        message={`Remove “${pendingDelete ? clientDisplayName(pendingDelete) : 'this customer'}” from the customer directory?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ClientsPage
