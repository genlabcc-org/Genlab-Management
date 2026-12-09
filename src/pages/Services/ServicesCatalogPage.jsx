import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Package, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useCatalogItems, useClients } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import {
  createCatalogItem,
  deleteCatalogItem,
  updateCatalogItem,
} from '../../services/db/catalogService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import { customerTypeMeta } from '../Onboarding/customerOnboardingConstants.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import {
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import {
  FieldRow,
  InfoTip,
  SelectOrTypeCombobox,
} from '../../components/common/HorizontalForm/HorizontalForm.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import OrganizationBadge from '../../components/common/OrganizationBadge/OrganizationBadge.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import SearchInput from '../../components/common/SearchInput/SearchInput.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import styles from './ServicesCatalogPage.module.css'

const SERVICE_CATEGORIES = [
  'Marketing',
  'Software',
  'Photoshoot',
  'Video Production',
  'Branding & Design',
  'UI/UX Design',
  'Web Development',
  'Mobile App Development',
  'Social Media Management',
  'SEO & Content',
  'Consulting',
  'Training & Workshop',
  'Maintenance & Support',
]

const SERVICE_UNITS = [
  'Hour',
  'Day',
  'Week',
  'Month',
  'Quarter',
  'Year',
  'Project',
  'Session',
  'Sprint',
  'Retainer',
  'Campaign',
  'Deliverable',
  'Shoot',
  'Unit',
]

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/
const INTEGER_PATTERN = /^\d+$/

function clientOptionName(client) {
  return String(
    client?.displayName ||
      client?.clientName ||
      client?.companyName ||
      client?.company ||
      client?.name ||
      '',
  ).trim()
}

function clientMatchesOrg(client, organizationId, orgById) {
  if (!organizationId) return true
  if (client.organizationId === organizationId) return true
  const targetName = String(orgById.get(organizationId)?.name || '')
    .trim()
    .toLowerCase()
  const clientOrgName = String(
    (client.organizationId && orgById.get(client.organizationId)?.name) ||
      client.organization ||
      '',
  )
    .trim()
    .toLowerCase()
  return Boolean(targetName && clientOrgName && targetName === clientOrgName)
}

function findMatchingClient(clients, name, organizationId, orgById) {
  const target = String(name || '')
    .trim()
    .toLowerCase()
  if (!target) return null
  return (
    clients.find(
      (c) =>
        clientOptionName(c).toLowerCase() === target &&
        clientMatchesOrg(c, organizationId, orgById),
    ) ||
    clients.find((c) => clientOptionName(c).toLowerCase() === target) ||
    null
  )
}

function emptyItemForm() {
  return {
    organizationId: '',
    name: '',
    type: 'service',
    service: '',
    unit: '',
    quantity: '',
    sellingPrice: '',
    description: '',
  }
}

function validateItem(values, { requireOrganization = false } = {}) {
  const errors = {}
  if (requireOrganization && !values.organizationId) {
    errors.organizationId = 'Select an organization.'
  }

  if (!values.name.trim()) {
    errors.name = 'Client or item name is required.'
  }

  if (!String(values.service || '').trim()) {
    errors.service = 'Select a service category.'
  }

  if (!String(values.unit || '').trim()) {
    errors.unit = 'Select a unit.'
  }

  const rawQuantity = String(values.quantity ?? '').trim()
  if (!rawQuantity) {
    errors.quantity = 'Quantity is required.'
  } else if (!INTEGER_PATTERN.test(rawQuantity) || Number(rawQuantity) < 1) {
    errors.quantity = 'Enter a whole number (1 or more).'
  }

  const rawPrice = String(values.sellingPrice ?? '').trim()
  if (!rawPrice) {
    errors.sellingPrice = 'Selling price is required.'
  } else if (!PRICE_PATTERN.test(rawPrice)) {
    errors.sellingPrice = 'Enter a valid amount (up to 2 decimal places).'
  }
  return errors
}

function formatInr(amount) {
  const num = Number(amount)
  if (!Number.isFinite(num)) return 'INR 0.00'
  return `INR ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function ServicesCatalogPage() {
  const { items, loading, error } = useCatalogItems()
  const { clients, loading: clientsLoading } = useClients()
  const { organizations, loading: orgsLoading, error: orgsError } = useOrganizations()

  const [values, setValues] = useState(emptyItemForm)
  const [errors, setErrors] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [orgFilter, setOrgFilter] = useState('all')
  const [serviceFilter, setServiceFilter] = useState('all')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const orgById = useMemo(() => {
    const map = new Map()
    organizations.forEach((org) => map.set(org.id, org))
    return map
  }, [organizations])

  const resolveOrg = useCallback(
    (rec) => {
      if (rec?.organizationId && orgById.has(rec.organizationId)) {
        return orgById.get(rec.organizationId)
      }
      if (rec?.organization) {
        const lower = String(rec.organization).trim().toLowerCase()
        return (
          organizations.find((o) => String(o.name || '').trim().toLowerCase() === lower) || {
            name: rec.organization,
          }
        )
      }
      return null
    },
    [orgById, organizations],
  )

  const organizationOptions = useMemo(
    () =>
      organizations.map((org) => ({
        value: org.id,
        label: org.name,
      })),
    [organizations],
  )

  const selectedOrganization = useMemo(
    () => (values.organizationId ? orgById.get(values.organizationId) || null : null),
    [orgById, values.organizationId],
  )

  const orgFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All organizations' },
      ...organizations.map((org) => ({ value: org.id, label: org.name })),
      { value: '__unassigned__', label: 'Unassigned' },
    ],
    [organizations],
  )

  const clientNameOptions = useMemo(() => {
    const seen = new Set()
    const options = []
    clients.forEach((client) => {
      if (!clientMatchesOrg(client, values.organizationId, orgById)) return
      const label = clientOptionName(client)
      if (!label) return
      const key = label.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)

      const company = String(client.companyName || client.company || '').trim()
      const orgName =
        (client.organizationId && orgById.get(client.organizationId)?.name) ||
        client.organization ||
        ''
      const typeLabel = customerTypeMeta(client.customerType).label
      const sublabel = [
        company && company !== label ? company : '',
        values.organizationId ? typeLabel : orgName,
      ]
        .filter(Boolean)
        .join(' · ')
      options.push({ value: label, label, sublabel })
    })
    return options
  }, [clients, orgById, values.organizationId])

  const serviceOptions = useMemo(() => {
    const customServices = items.map((item) => String(item.service || '').trim()).filter(Boolean)
    return [...new Set([...SERVICE_CATEGORIES, ...customServices])]
  }, [items])

  const unitOptions = useMemo(() => {
    const customUnits = items.map((item) => String(item.unit || '').trim()).filter(Boolean)
    return [...new Set([...SERVICE_UNITS, ...customUnits])]
  }, [items])

  const serviceFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All services' },
      ...serviceOptions.map((service) => ({ value: service, label: service })),
    ],
    [serviceOptions],
  )

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (serviceFilter !== 'all' && (item.service || '') !== serviceFilter) return false

      const org = resolveOrg(item)
      const orgName = org?.name || ''
      if (orgFilter === '__unassigned__' && orgName) return false
      if (orgFilter !== 'all' && orgFilter !== '__unassigned__') {
        const targetOrgName = orgById.get(orgFilter)?.name || ''
        const matchesId = item.organizationId === orgFilter
        const matchesName =
          targetOrgName && orgName.trim().toLowerCase() === targetOrgName.trim().toLowerCase()
        if (!matchesId && !matchesName) return false
      }

      if (!q) return true
      return [
        item.name,
        orgName,
        item.service,
        item.unit,
        item.quantity,
        item.description,
      ].some((field) => String(field ?? '').toLowerCase().includes(q))
    })
  }, [items, query, orgFilter, serviceFilter, resolveOrg, orgById])

  const handleChange = useCallback((event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev))
  }, [])

  const handleOrganizationChange = useCallback(
    (event) => {
      const nextOrgId = event.target.value
      setValues((prev) => {
        const matchedClient = findMatchingClient(clients, prev.name, prev.organizationId, orgById)
        const keepName =
          !matchedClient || clientMatchesOrg(matchedClient, nextOrgId, orgById)
        return {
          ...prev,
          organizationId: nextOrgId,
          name: keepName ? prev.name : '',
        }
      })
      setErrors((prev) => (prev.organizationId ? { ...prev, organizationId: undefined } : prev))
    },
    [clients, orgById],
  )

  const handleNameChange = useCallback(
    (event) => {
      const nextValue = event.target.value
      const matchedClient = findMatchingClient(clients, nextValue, values.organizationId, orgById)
      const matchedOrgId = resolveOrg(matchedClient)?.id || ''

      setValues((prev) => ({
        ...prev,
        name: nextValue,
        organizationId: prev.organizationId || matchedOrgId,
      }))
      setErrors((prev) => {
        if (!prev.name && !(matchedOrgId && prev.organizationId)) return prev
        return {
          ...prev,
          ...(prev.name ? { name: undefined } : {}),
          ...(matchedOrgId && prev.organizationId ? { organizationId: undefined } : {}),
        }
      })
    },
    [clients, orgById, resolveOrg, values.organizationId],
  )

  const handleReset = useCallback(() => {
    setValues(emptyItemForm())
    setErrors({})
    setEditingId(null)
  }, [])

  const handleEdit = useCallback(
    (item) => {
      const resolvedOrgId =
        item.organizationId && orgById.has(item.organizationId)
          ? item.organizationId
          : resolveOrg(item)?.id || ''
      setEditingId(item.id)
      setValues({
        organizationId: resolvedOrgId,
        name: item.name || '',
        type: 'service',
        service: item.service || '',
        unit: item.unit || '',
        quantity: item.quantity != null ? String(item.quantity) : '',
        sellingPrice: item.sellingPrice != null ? String(item.sellingPrice) : '',
        description: item.description || '',
      })
      setErrors({})
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [orgById, resolveOrg],
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return

    const nextErrors = validateItem(values, {
      requireOrganization: organizationOptions.length > 0,
    })
    setErrors(nextErrors)

    const errorKeys = Object.keys(nextErrors)
    if (errorKeys.length) {
      const errorIdMap = {
        organizationId: 'item-organization',
        name: 'item-name',
        service: 'item-service',
        unit: 'item-unit',
        quantity: 'item-quantity',
        sellingPrice: 'item-sellingPrice',
      }
      const targetId = errorIdMap[errorKeys[0]]
      if (targetId) {
        requestAnimationFrame(() => document.getElementById(targetId)?.focus())
      }
      return
    }

    const trimmedName = values.name.trim()
    const matchedClient = findMatchingClient(clients, trimmedName, values.organizationId, orgById)
    const selectedOrg = values.organizationId ? orgById.get(values.organizationId) || null : null

    const payload = {
      organizationId: selectedOrg?.id || '',
      organization: selectedOrg?.name || '',
      name: trimmedName,
      clientId: matchedClient?.id || '',
      type: 'service',
      service: values.service.trim(),
      unit: values.unit.trim(),
      quantity: Number(String(values.quantity).trim()),
      currency: 'INR',
      sellingPrice: Number(values.sellingPrice.trim()),
      description: values.description.trim(),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateCatalogItem(editingId, payload)
        setToast(`“${payload.name}” updated.`)
      } else {
        await createCatalogItem(payload)
        setToast(`“${payload.name}” added to catalog.`)
      }
      handleReset()
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
    setSaving(false)
  }

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setPendingDelete(null)
    try {
      await deleteCatalogItem(target.id)
      if (editingId === target.id) handleReset()
      setToast(`Removed “${target.name}” from catalog.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Services / Product Catalog"
        subtitle="Track billable services, responsible organizations, units, quantities, and rates."
      />

      <form onSubmit={handleSubmit} noValidate className={styles.formCard} aria-labelledby="catalog-form-title">
        <div className={styles.cardHeader}>
          <h2 id="catalog-form-title" className={styles.cardTitle}>
            {editingId ? 'Edit Service' : 'New Service'}
          </h2>
        </div>

        <div className={styles.topRows}>
          <FieldRow
            label="Organization"
            htmlFor="item-organization"
            required={organizationOptions.length > 0}
            info="Select the organization performing or responsible for this service."
            infoVariant="help"
            error={errors.organizationId || orgsError}
            errorId="item-organization-error"
          >
            <SelectInput
              id="item-organization"
              name="organizationId"
              value={values.organizationId}
              onChange={handleOrganizationChange}
              options={organizationOptions}
              placeholder={
                orgsLoading
                  ? 'Loading organizations…'
                  : organizationOptions.length
                    ? 'Select organization'
                    : 'No organizations created yet'
              }
              disabled={orgsLoading || !organizationOptions.length}
              invalid={Boolean(errors.organizationId)}
              aria-describedby={errors.organizationId ? 'item-organization-error' : undefined}
            />
            {!orgsLoading && organizationOptions.length === 0 && !orgsError && (
              <p className={styles.orgHint}>
                Create organizations under{' '}
                <Link to="/organizations" className={styles.orgHintLink}>
                  Administration → Organizations
                </Link>
                .
              </p>
            )}
          </FieldRow>

          <FieldRow
            label="Name"
            htmlFor="item-name"
            required
            info={
              selectedOrganization
                ? `Clients and customers under ${selectedOrganization.name}.`
                : 'Select an onboarded customer or choose an organization above to filter.'
            }
            infoVariant="help"
            error={errors.name}
            errorId="item-name-error"
          >
            <SelectOrTypeCombobox
              id="item-name"
              name="name"
              autoComplete="off"
              required
              value={values.name}
              options={clientNameOptions}
              placeholder={
                clientsLoading
                  ? 'Loading onboarded clients…'
                  : selectedOrganization
                    ? clientNameOptions.length
                      ? `Select client under ${selectedOrganization.name} or enter name`
                      : `No clients under ${selectedOrganization.name} — enter name`
                    : clientNameOptions.length
                      ? 'Select onboarded client or enter name'
                      : 'Enter client or service name'
              }
              emptyMessage={
                clientsLoading
                  ? 'Loading onboarded clients…'
                  : selectedOrganization
                    ? `No onboarded clients found under ${selectedOrganization.name}`
                    : 'No onboarded clients yet — type a name above'
              }
              ariaLabel="Onboarded clients"
              onChange={handleNameChange}
              invalid={Boolean(errors.name)}
              errorId="item-name-error"
            />
          </FieldRow>

          <FieldRow
            label="Type"
            info="All catalog entries are tracked as billable services."
            infoVariant="help"
          >
            <div className={styles.fixedTypeRow}>
              <Badge tone="info">Service</Badge>
            </div>
          </FieldRow>

          <FieldRow
            label="Service"
            htmlFor="item-service"
            required
            info="Choose the service category (for example: Marketing, Software, or Photoshoot)."
            infoVariant="help"
            error={errors.service}
            errorId="item-service-error"
          >
            <SelectInput
              id="item-service"
              name="service"
              searchable
              searchPlaceholder="Search services…"
              value={values.service}
              onChange={handleChange}
              options={serviceOptions}
              placeholder="Select service"
              invalid={Boolean(errors.service)}
              aria-describedby={errors.service ? 'item-service-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Unit"
            htmlFor="item-unit"
            required
            info="Billing unit for the service (for example: Hour, Day, Month, or Project)."
            infoVariant="help"
            error={errors.unit}
            errorId="item-unit-error"
          >
            <SelectInput
              id="item-unit"
              name="unit"
              searchable
              searchPlaceholder="Search units…"
              value={values.unit}
              onChange={handleChange}
              options={unitOptions}
              placeholder="Select unit"
              invalid={Boolean(errors.unit)}
              aria-describedby={errors.unit ? 'item-unit-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Quantity"
            htmlFor="item-quantity"
            required
            info="Whole number quantity of service units (integer, 1 or more)."
            infoVariant="help"
            error={errors.quantity}
            errorId="item-quantity-error"
          >
            <TextInput
              id="item-quantity"
              name="quantity"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              placeholder="Enter integer quantity (e.g. 1)"
              value={values.quantity}
              onChange={handleChange}
              invalid={Boolean(errors.quantity)}
              aria-required="true"
              aria-describedby={errors.quantity ? 'item-quantity-error' : undefined}
            />
          </FieldRow>
        </div>

        <section className={styles.salesSection} aria-labelledby="sales-info-heading">
          <h3 id="sales-info-heading" className={styles.sectionTitle}>
            Sales Information
          </h3>

          <div className={styles.salesGrid}>
            <div className={styles.salesCol}>
              <div className={styles.salesLabelWrap}>
                <label htmlFor="item-sellingPrice" className={styles.salesLabelRequired}>
                  <span className={styles.dashedLabel}>Selling Price</span>
                  <span className={styles.requiredMark} aria-hidden="true">
                    *
                  </span>
                </label>
                <InfoTip
                  label="Selling Price"
                  text="Default rate charged to customers per unit in INR."
                  iconVariant="help"
                />
              </div>

              <div className={styles.salesControlWrap}>
                <div
                  className={`${styles.priceInputGroup} ${
                    errors.sellingPrice ? styles.controlInvalid : ''
                  }`}
                >
                  <span className={styles.currencyPrefix}>INR</span>
                  <span className={styles.priceDivider} aria-hidden="true" />
                  <input
                    id="item-sellingPrice"
                    name="sellingPrice"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={values.sellingPrice}
                    onChange={handleChange}
                    aria-required="true"
                    aria-invalid={Boolean(errors.sellingPrice) || undefined}
                    aria-describedby={errors.sellingPrice ? 'item-price-error' : undefined}
                    className={styles.priceInput}
                  />
                </div>
                {errors.sellingPrice && (
                  <p id="item-price-error" className={styles.errorText}>
                    {errors.sellingPrice}
                  </p>
                )}
              </div>
            </div>

            <div className={styles.salesCol}>
              <label htmlFor="item-description" className={styles.salesLabel}>
                Description
              </label>
              <div className={styles.salesControlWrap}>
                <TextareaInput
                  id="item-description"
                  name="description"
                  rows={3}
                  placeholder="Describe what is included in this service"
                  value={values.description}
                  onChange={handleChange}
                  className={styles.descriptionInput}
                />
              </div>
            </div>
          </div>
        </section>

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            {editingId ? 'Cancel edit' : 'Reset'}
          </Button>
          <Button type="submit" icon={Plus} disabled={saving}>
            {saving ? 'Saving…' : editingId ? 'Update item' : 'Save item'}
          </Button>
        </footer>
      </form>

      {/* Catalog Items Directory */}
      <section className={styles.listCard} aria-labelledby="catalog-table-caption">
        <div className={styles.listToolbar}>
          <div className={styles.listTitleRow}>
            <h2 id="catalog-table-caption" className={styles.cardTitle}>
              Catalog Items
            </h2>
            <Badge tone="neutral">{filteredItems.length}</Badge>
          </div>

          <div className={styles.listFilters}>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search client, org, service or unit"
              className={styles.searchBox}
            />
            <SelectInput
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              options={orgFilterOptions}
              className={styles.orgFilterSelect}
              aria-label="Filter by organization"
            />
            <SelectInput
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              options={serviceFilterOptions}
              className={styles.serviceFilterSelect}
              aria-label="Filter by service category"
            />
          </div>
        </div>

        <DataStatus loading={loading} error={error} rows={3} label="Loading catalog items" />

        {!loading && !error && !filteredItems.length && (
          <EmptyState
            icon={Package}
            title={items.length ? 'No matching items' : 'No catalog items yet'}
            description={
              items.length
                ? 'Try clearing your search or switching the organization/service filters.'
                : 'Add your first service using the New Service form above.'
            }
          />
        )}

        {!loading && !error && filteredItems.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="catalog-table-caption"
            className={styles.tableWrap}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Organization</th>
                  <th scope="col">Type</th>
                  <th scope="col">Service</th>
                  <th scope="col">Unit</th>
                  <th scope="col">Quantity</th>
                  <th scope="col">Selling Price</th>
                  <th scope="col" className={styles.actionsHeader}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const orgName = resolveOrg(item)?.name || ''
                  return (
                    <tr key={item.id}>
                      <th scope="row" className={styles.itemHeaderCell}>
                        <p className={styles.itemName}>{item.name}</p>
                        {item.description && (
                          <p className={styles.itemDesc} title={item.description}>
                            {item.description}
                          </p>
                        )}
                      </th>
                      <td>
                        <OrganizationBadge
                          organizationId={item.organizationId}
                          organizationName={orgName}
                          organizations={organizations}
                        />
                      </td>
                      <td>
                        <Badge tone="info">Service</Badge>
                      </td>
                      <td className={styles.serviceCell}>{item.service || '—'}</td>
                      <td className={styles.unitCell}>{item.unit || '—'}</td>
                      <td className={styles.qtyCell}>{item.quantity ?? '—'}</td>
                      <td className={styles.priceCell}>{formatInr(item.sellingPrice)}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <IconButton
                            icon={Pencil}
                            label={`Edit ${item.name}`}
                            variant="ghost"
                            size={15}
                            onClick={() => handleEdit(item)}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Delete ${item.name}`}
                            variant="ghost"
                            size={15}
                            className={styles.deleteBtn}
                            onClick={() => setPendingDelete(item)}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete catalog item"
        message={`Remove “${pendingDelete?.name || 'this service'}” from Services / Product Catalog?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ServicesCatalogPage
