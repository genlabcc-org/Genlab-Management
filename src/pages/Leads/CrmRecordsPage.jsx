import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Eye,
  Mail,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { SERVICE_CATEGORIES } from '../../constants/services.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import { SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import { FieldRow } from '../../components/common/HorizontalForm/HorizontalForm.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import OrganizationBadge from '../../components/common/OrganizationBadge/OrganizationBadge.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import LeadDetailDialog from './LeadDetailDialog.jsx'
import MonthYearPicker from './MonthYearPicker.jsx'
import {
  buildLeadPayload,
  DATE_PATTERN,
  emptyLeadContact,
  emptyLeadForm,
  formatContactDate,
  formatYearMonth,
  getCrmRecordName,
  LEAD_STATUSES,
  leadStatusMeta,
  leadToFormValues,
  validateLeadForm,
} from './leadsConstants.js'
import styles from './LeadsPage.module.css'

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...LEAD_STATUSES.map(({ value, label }) => ({ value, label })),
]

function fieldIdForErrorKey(key) {
  if (key === 'organizationId') return 'crm-organization'
  if (key === 'clientName') return 'crm-clientName'
  if (key === 'service') return 'crm-service'
  if (key === 'monthOfContact') return 'crm-month'
  if (key === 'contactDate') return 'crm-contactDate'
  if (key === 'status') return 'crm-status'
  const match = /^contact(Name|Number|Email)_(\d+)$/.exec(key)
  if (match) {
    const [, field, index] = match
    const map = { Name: 'name', Number: 'number', Email: 'email' }
    return `crm-contact-${map[field]}-${index}`
  }
  return null
}

function CrmRecordsPage({
  title,
  subtitle,
  singularLabel,
  pluralLabel,
  nameLabel,
  includeServiceField = false,
  includeDealFields = false,
  records,
  loading,
  error,
  onCreate,
  onUpdate,
  onDelete,
}) {
  const nameFieldLabel = nameLabel || (includeDealFields ? 'Company Name' : 'Client Name')
  const tableNameLabel = nameLabel || (includeDealFields ? 'Company Name' : 'Client')
  const { organizations, loading: orgsLoading, error: orgsError } = useOrganizations()

  const [values, setValues] = useState(() =>
    emptyLeadForm({ includeDealFields, includeServiceField }),
  )
  const [errors, setErrors] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)

  const [query, setQuery] = useState('')
  const [orgFilter, setOrgFilter] = useState('all')
  const [serviceFilter, setServiceFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedRecord, setSelectedRecord] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const orgById = useMemo(() => {
    const map = new Map()
    organizations.forEach((org) => map.set(org.id, org.name))
    return map
  }, [organizations])

  const resolveOrgName = useCallback(
    (rec) => (rec.organizationId && orgById.get(rec.organizationId)) || rec.organization || '',
    [orgById],
  )

  const organizationOptions = useMemo(
    () =>
      organizations.map((org) => ({
        value: org.id,
        label: org.name,
        sublabel: org.location || '',
      })),
    [organizations],
  )

  const orgFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All organizations' },
      ...organizations.map((org) => ({ value: org.id, label: org.name })),
      { value: '__unassigned__', label: 'Unassigned' },
    ],
    [organizations],
  )

  const serviceOptions = useMemo(() => {
    const custom = records.map((rec) => String(rec.service || '').trim()).filter(Boolean)
    return [...new Set([...SERVICE_CATEGORIES, ...custom])]
  }, [records])

  const serviceFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All services' },
      ...serviceOptions.map((service) => ({ value: service, label: service })),
    ],
    [serviceOptions],
  )

  const stats = useMemo(() => {
    if (includeDealFields) {
      let active = 0
      let closing = 0
      let won = 0
      records.forEach((r) => {
        if (r.status === 'Won') won += 1
        else if (r.status !== 'Lost') active += 1
        if (r.status === 'Proposal Sent' || r.status === 'Negotiation') closing += 1
      })
      return [
        { label: `Total ${pluralLabel}`, value: records.length, icon: Briefcase, tone: '' },
        { label: 'Active pipeline', value: active, icon: TrendingUp, tone: 'statIconInfo' },
        { label: 'Proposal / Negotiation', value: closing, icon: CalendarDays, tone: 'statIconWarning' },
        { label: 'Won deals', value: won, icon: CheckCircle2, tone: 'statIconSuccess' },
      ]
    }

    let assigned = 0
    let totalContacts = 0
    let multiContact = 0
    records.forEach((r) => {
      if (resolveOrgName(r)) assigned += 1
      const count = Array.isArray(r.contacts) ? r.contacts.length : r.primaryContact ? 1 : 0
      totalContacts += count
      if (count > 1) multiContact += 1
    })
    return [
      { label: `Total ${pluralLabel}`, value: records.length, icon: Briefcase, tone: '' },
      { label: 'Assigned to org', value: assigned, icon: Building2, tone: 'statIconSuccess' },
      { label: 'Total contacts', value: totalContacts, icon: Users, tone: 'statIconInfo' },
      { label: 'Multi-contact leads', value: multiContact, icon: TrendingUp, tone: 'statIconWarning' },
    ]
  }, [includeDealFields, pluralLabel, records, resolveOrgName])

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase()
    return records.filter((rec) => {
      if (includeDealFields && statusFilter !== 'all' && rec.status !== statusFilter) return false
      if (includeServiceField && serviceFilter !== 'all' && (rec.service || '') !== serviceFilter) {
        return false
      }

      const orgName = resolveOrgName(rec)
      if (orgFilter === '__unassigned__' && orgName) return false
      if (orgFilter !== 'all' && orgFilter !== '__unassigned__') {
        const selectedName = orgById.get(orgFilter) || ''
        const matchesId = rec.organizationId === orgFilter
        const matchesName =
          selectedName && orgName.trim().toLowerCase() === selectedName.trim().toLowerCase()
        if (!matchesId && !matchesName) return false
      }

      if (!q) return true
      const contacts = Array.isArray(rec.contacts) ? rec.contacts : []
      const contactTokens = contacts.flatMap((c) => [
        c.name,
        c.contactNumber,
        c.email,
        c.designation,
        c.department,
      ])
      const dealTokens = includeDealFields
        ? [
            formatYearMonth(rec.monthOfContact),
            formatContactDate(rec.contactDate),
            rec.contactDate,
            rec.status,
          ]
        : []
      const serviceTokens = includeServiceField ? [rec.service] : []
      return [
        rec.companyName,
        rec.clientName,
        orgName,
        ...serviceTokens,
        ...dealTokens,
        ...contactTokens,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [
    records,
    query,
    orgFilter,
    serviceFilter,
    statusFilter,
    includeDealFields,
    includeServiceField,
    resolveOrgName,
    orgById,
  ])

  const handleChange = useCallback((event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev))
  }, [])

  const handleMonthChange = useCallback((event) => {
    const nextMonth = event.target.value
    setValues((prev) => ({
      ...prev,
      monthOfContact: nextMonth,
      contactDate:
        prev.contactDate && nextMonth && prev.contactDate.startsWith(nextMonth)
          ? prev.contactDate
          : '',
    }))
    setErrors((prev) =>
      prev.monthOfContact || prev.contactDate
        ? { ...prev, monthOfContact: undefined, contactDate: undefined }
        : prev,
    )
  }, [])

  const handleContactDateChange = useCallback((event) => {
    const nextDate = event.target.value
    const nextMonth = DATE_PATTERN.test(nextDate) ? nextDate.slice(0, 7) : ''
    setValues((prev) => ({
      ...prev,
      contactDate: nextDate,
      ...(nextMonth ? { monthOfContact: nextMonth } : {}),
    }))
    setErrors((prev) =>
      prev.contactDate || (nextMonth && prev.monthOfContact)
        ? {
            ...prev,
            contactDate: undefined,
            ...(nextMonth ? { monthOfContact: undefined } : {}),
          }
        : prev,
    )
  }, [])

  const handleContactChange = useCallback((index, field, value) => {
    setValues((prev) => ({
      ...prev,
      contacts: prev.contacts.map((c, i) => (i === index ? { ...c, [field]: value } : c)),
    }))
    const errKeyMap = {
      name: `contactName_${index}`,
      contactNumber: `contactNumber_${index}`,
      email: `contactEmail_${index}`,
    }
    const errKey = errKeyMap[field]
    if (errKey) {
      setErrors((prev) => (prev[errKey] ? { ...prev, [errKey]: undefined } : prev))
    }
  }, [])

  const handleAddContact = useCallback(() => {
    setValues((prev) => ({
      ...prev,
      contacts: [...prev.contacts, emptyLeadContact()],
    }))
  }, [])

  const handleRemoveContact = useCallback((id) => {
    setValues((prev) => ({
      ...prev,
      contacts: prev.contacts.filter((c) => c.id !== id),
    }))
    setErrors({})
  }, [])

  const handleReset = useCallback(() => {
    setValues(emptyLeadForm({ includeDealFields, includeServiceField }))
    setErrors({})
    setEditingId(null)
  }, [includeDealFields, includeServiceField])

  const handleEdit = useCallback(
    (rec) => {
      setEditingId(rec.id)
      setValues(leadToFormValues(rec, { includeDealFields, includeServiceField }))
      setErrors({})
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [includeDealFields, includeServiceField],
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return

    const nextErrors = validateLeadForm(values, {
      requireOrganization: organizationOptions.length > 0,
      includeDealFields,
      includeServiceField,
    })
    setErrors(nextErrors)

    const errorKeys = Object.keys(nextErrors)
    if (errorKeys.length) {
      const targetId = fieldIdForErrorKey(errorKeys[0])
      if (targetId) {
        requestAnimationFrame(() => document.getElementById(targetId)?.focus())
      }
      return
    }

    const payload = buildLeadPayload(values, organizations, {
      includeDealFields,
      includeServiceField,
    })
    const savedName = getCrmRecordName(payload)
    setSaving(true)
    try {
      if (editingId) {
        await onUpdate(editingId, payload)
        setToast(`Updated ${singularLabel} “${savedName}”.`)
      } else {
        await onCreate(payload)
        setToast(`Added ${singularLabel} “${savedName}”.`)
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
      await onDelete(target.id)
      if (editingId === target.id) handleReset()
      if (selectedRecord?.id === target.id) setSelectedRecord(null)
      setToast(`Removed ${singularLabel} “${getCrmRecordName(target)}”.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const hasFilters = Boolean(
    query.trim() ||
      orgFilter !== 'all' ||
      (includeServiceField && serviceFilter !== 'all') ||
      (includeDealFields && statusFilter !== 'all'),
  )
  const capSingular = singularLabel[0].toUpperCase() + singularLabel.slice(1)

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder={`Search ${pluralLabel}, org, ${includeServiceField ? 'service, ' : ''}contact or email`}
          label={`Search ${pluralLabel}`}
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
          {includeServiceField && (
            <SelectInput
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              options={serviceFilterOptions}
              className={styles.topbarSelect}
              aria-label="Filter by service"
            />
          )}
          {includeDealFields && (
            <SelectInput
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className={styles.topbarSelect}
              aria-label="Filter by status"
            />
          )}
        </div>
      </TopbarActions>

      <TopbarActions slot="actions">
        <Button
          size="sm"
          icon={Plus}
          onClick={() => {
            handleReset()
            window.scrollTo({ top: 0, behavior: 'smooth' })
            requestAnimationFrame(() =>
              document
                .getElementById(organizationOptions.length ? 'crm-organization' : 'crm-clientName')
                ?.focus(),
            )
          }}
        >
          New {singularLabel}
        </Button>
      </TopbarActions>

      <PageHeader title={title} subtitle={subtitle} />

      {/* Summary stats */}
      <section className={styles.statsGrid} aria-label={`${title} summary`}>
        {stats.map((item) => {
          const StatIcon = item.icon
          return (
            <div key={item.label} className={styles.statCard}>
              <span className={`${styles.statIcon} ${item.tone ? styles[item.tone] : ''}`}>
                <StatIcon size={18} aria-hidden="true" />
              </span>
              <div>
                <p className={styles.statValue}>{item.value}</p>
                <p className={styles.statLabel}>{item.label}</p>
              </div>
            </div>
          )
        })}
      </section>

      {/* New / Edit Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className={styles.formCard}
        aria-labelledby="crm-form-title"
      >
        <div className={styles.cardHeader}>
          <h2 id="crm-form-title" className={styles.cardTitle}>
            {editingId ? `Edit ${capSingular}` : `Add ${capSingular}`}
          </h2>
        </div>

        <div className={styles.rowsStack}>
          <FieldRow
            label="Organization"
            htmlFor="crm-organization"
            required={organizationOptions.length > 0}
            info={`Select the organization handling this ${singularLabel}.`}
            error={errors.organizationId || orgsError}
            errorId="crm-organization-error"
          >
            <SelectInput
              id="crm-organization"
              name="organizationId"
              value={values.organizationId}
              onChange={handleChange}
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
              aria-describedby={errors.organizationId ? 'crm-organization-error' : undefined}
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
            label={nameFieldLabel}
            htmlFor="crm-clientName"
            required
            error={errors.clientName}
            errorId="crm-clientName-error"
          >
            <TextInput
              id="crm-clientName"
              name="clientName"
              autoComplete="organization"
              placeholder={includeDealFields ? 'Enter company name' : 'Enter client or prospect name'}
              value={values.clientName}
              onChange={handleChange}
              invalid={Boolean(errors.clientName)}
              aria-describedby={errors.clientName ? 'crm-clientName-error' : undefined}
            />
          </FieldRow>

          {includeServiceField && (
            <FieldRow
              label="Service"
              htmlFor="crm-service"
              required
              info={`Select the service category for this ${singularLabel}.`}
              error={errors.service}
              errorId="crm-service-error"
            >
              <SelectInput
                id="crm-service"
                name="service"
                searchable
                searchPlaceholder="Search services…"
                value={values.service}
                onChange={handleChange}
                options={serviceOptions}
                placeholder="Select service"
                invalid={Boolean(errors.service)}
                aria-describedby={errors.service ? 'crm-service-error' : undefined}
              />
            </FieldRow>
          )}

          {includeDealFields && (
            <>
              <FieldRow
                label="Month & Date"
                required
                info="Select the contact month and optional exact contact date."
                error={errors.monthOfContact || errors.contactDate}
                errorId="crm-month-error"
                asFieldset
              >
                <div className={styles.monthDatePair}>
                  <MonthYearPicker
                    id="crm-month"
                    name="monthOfContact"
                    value={values.monthOfContact}
                    onChange={handleMonthChange}
                    invalid={Boolean(errors.monthOfContact)}
                    errorId="crm-month-error"
                  />
                  <TextInput
                    id="crm-contactDate"
                    name="contactDate"
                    type="date"
                    placeholder="Select contact date"
                    aria-label="Date of contact"
                    value={values.contactDate || ''}
                    onChange={handleContactDateChange}
                    invalid={Boolean(errors.contactDate)}
                  />
                </div>
              </FieldRow>

              <FieldRow
                label="Status"
                htmlFor="crm-status"
                required
                error={errors.status}
                errorId="crm-status-error"
              >
                <SelectInput
                  id="crm-status"
                  name="status"
                  value={values.status}
                  onChange={handleChange}
                  options={LEAD_STATUSES.map(({ value, label }) => ({ value, label }))}
                  invalid={Boolean(errors.status)}
                />
              </FieldRow>
            </>
          )}
        </div>

        {/* Contact Info (Primary + Multiple Additional Contacts) */}
        <section className={styles.contactsSection} aria-labelledby="crm-contacts-heading">
          <div className={styles.contactsHead}>
            <div>
              <h3 id="crm-contacts-heading" className={styles.sectionTitle}>
                Contact Information
              </h3>
              <p className={styles.sectionSub}>
                Add the primary contact and any additional stakeholder contacts.
              </p>
            </div>
            <button type="button" onClick={handleAddContact} className={styles.addContactBtn}>
              <Plus size={15} aria-hidden="true" />
              Add Contact Info
            </button>
          </div>

          <div className={styles.contactList}>
            {values.contacts.map((contact, index) => {
              const isPrimary = index === 0
              const nameErr = errors[`contactName_${index}`]
              const numberErr = errors[`contactNumber_${index}`]
              const emailErr = errors[`contactEmail_${index}`]

              return (
                <div key={contact.id} className={styles.contactCard}>
                  <div className={styles.contactCardHead}>
                    <div className={styles.contactCardTitleRow}>
                      <span className={styles.contactTitle}>
                        {isPrimary ? 'Primary Contact' : `Contact Info ${index + 1}`}
                      </span>
                      {isPrimary && <Badge tone="primary">Primary</Badge>}
                    </div>
                    {!isPrimary && (
                      <button
                        type="button"
                        onClick={() => handleRemoveContact(contact.id)}
                        className={styles.removeContactBtn}
                        aria-label={`Remove Contact Info ${index + 1}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className={styles.contactGrid}>
                    <div className={styles.fieldCol}>
                      <label htmlFor={`crm-contact-name-${index}`} className={styles.subLabel}>
                        Name
                        {isPrimary && (
                          <span className={styles.requiredMark} aria-hidden="true">
                            *
                          </span>
                        )}
                      </label>
                      <TextInput
                        id={`crm-contact-name-${index}`}
                        autoComplete="name"
                        placeholder="Contact person name"
                        value={contact.name}
                        onChange={(e) => handleContactChange(index, 'name', e.target.value)}
                        invalid={Boolean(nameErr)}
                      />
                      {nameErr && <p className={styles.errorText}>{nameErr}</p>}
                    </div>

                    <div className={styles.fieldCol}>
                      <label htmlFor={`crm-contact-number-${index}`} className={styles.subLabel}>
                        Contact Number
                      </label>
                      <TextInput
                        id={`crm-contact-number-${index}`}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                        value={contact.contactNumber}
                        onChange={(e) =>
                          handleContactChange(index, 'contactNumber', e.target.value)
                        }
                        invalid={Boolean(numberErr)}
                      />
                      {numberErr && <p className={styles.errorText}>{numberErr}</p>}
                    </div>

                    <div className={styles.fieldCol}>
                      <label htmlFor={`crm-contact-email-${index}`} className={styles.subLabel}>
                        Email ID
                      </label>
                      <TextInput
                        id={`crm-contact-email-${index}`}
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="name@company.com"
                        value={contact.email}
                        onChange={(e) => handleContactChange(index, 'email', e.target.value)}
                        invalid={Boolean(emailErr)}
                      />
                      {emailErr && <p className={styles.errorText}>{emailErr}</p>}
                    </div>

                    <div className={styles.fieldCol}>
                      <label htmlFor={`crm-contact-designation-${index}`} className={styles.subLabel}>
                        Designation
                      </label>
                      <TextInput
                        id={`crm-contact-designation-${index}`}
                        autoComplete="organization-title"
                        placeholder="e.g. Head of Procurement"
                        value={contact.designation}
                        onChange={(e) => handleContactChange(index, 'designation', e.target.value)}
                      />
                    </div>

                    <div className={styles.fieldCol}>
                      <label htmlFor={`crm-contact-department-${index}`} className={styles.subLabel}>
                        Department
                      </label>
                      <TextInput
                        id={`crm-contact-department-${index}`}
                        placeholder="e.g. Operations"
                        value={contact.department}
                        onChange={(e) => handleContactChange(index, 'department', e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            {editingId ? 'Cancel edit' : 'Reset'}
          </Button>
          <Button type="submit" icon={Plus} disabled={saving}>
            {saving ? 'Saving…' : editingId ? `Update ${singularLabel}` : `Save ${singularLabel}`}
          </Button>
        </footer>
      </form>

      {/* Directory List */}
      <section className={styles.listCard} aria-labelledby="crm-table-caption">
        <div className={styles.listToolbar}>
          <div className={styles.listTitleRow}>
            <h2 id="crm-table-caption" className={styles.cardTitle}>
              {includeDealFields ? 'Deals Pipeline' : 'Leads Directory'}
            </h2>
            <Badge tone="neutral">{filteredRecords.length}</Badge>
          </div>

          {includeDealFields && (
            <div className={styles.statusPills} role="group" aria-label="Filter by status">
              <button
                type="button"
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
                className={`${styles.filterPill} ${
                  statusFilter === 'all' ? styles.filterPillActive : ''
                }`}
              >
                All
              </button>
              {LEAD_STATUSES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={statusFilter === s.value}
                  onClick={() => setStatusFilter(s.value)}
                  className={`${styles.filterPill} ${
                    statusFilter === s.value ? styles.filterPillActive : ''
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <DataStatus loading={loading} error={error} rows={4} label={`Loading ${pluralLabel}`} />

        {!loading && !error && filteredRecords.length === 0 && (
          <EmptyState
            icon={Briefcase}
            title={hasFilters ? `No matching ${pluralLabel}` : `No ${pluralLabel} yet`}
            description={
              hasFilters
                ? 'Try clearing your search or filters.'
                : `Add your first ${singularLabel} using the form above.`
            }
            action={
              hasFilters && (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery('')
                    setOrgFilter('all')
                    setServiceFilter('all')
                    setStatusFilter('all')
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        )}

        {!loading && !error && filteredRecords.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="crm-table-caption"
            className={styles.tableWrap}
          >
            <table
              className={`${styles.table} ${
                includeDealFields ? styles.tableDeal : styles.tableLead
              }`}
            >
              <thead>
                <tr>
                  <th scope="col">{tableNameLabel}</th>
                  <th scope="col">Organization</th>
                  {includeServiceField && <th scope="col">Service</th>}
                  <th scope="col">Primary Contact</th>
                  {includeDealFields ? (
                    <>
                      <th scope="col">Month &amp; Date</th>
                      <th scope="col">Status</th>
                    </>
                  ) : (
                    <th scope="col">Contacts</th>
                  )}
                  <th scope="col" className={styles.actionsHeader}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((rec) => {
                  const recordName = getCrmRecordName(rec)
                  const orgName = resolveOrgName(rec)
                  const contacts = Array.isArray(rec.contacts) ? rec.contacts : []
                  const primary = rec.primaryContact || contacts[0] || {}
                  const totalContacts = contacts.length || (primary.name ? 1 : 0)
                  const extraCount = Math.max(0, totalContacts - 1)
                  const roleMeta = [primary.designation, primary.department]
                    .filter(Boolean)
                    .join(' · ')
                  const statusMeta = leadStatusMeta(rec.status)

                  return (
                    <tr
                      key={rec.id}
                      className={styles.row}
                      onClick={() => setSelectedRecord(rec)}
                    >
                      <th scope="row" className={styles.clientCell}>
                        <div className={styles.clientLead}>
                          <Avatar name={recordName} />
                          <div className={styles.clientText}>
                            <p className={styles.clientName}>{recordName}</p>
                            {extraCount > 0 && (
                              <p className={styles.muted}>
                                +{extraCount} more contact{extraCount > 1 ? 's' : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </th>

                      <td>
                        <OrganizationBadge
                          organizationId={rec.organizationId}
                          organizationName={orgName}
                          organizations={organizations}
                        />
                      </td>

                      {includeServiceField && (
                        <td>
                          {rec.service ? (
                            <Badge tone="info">{rec.service}</Badge>
                          ) : (
                            <span className={styles.muted}>—</span>
                          )}
                        </td>
                      )}

                      <td>
                        <div className={styles.contactCol}>
                          <span className={styles.contactName}>{primary.name || '—'}</span>
                          {roleMeta && <span className={styles.muted}>{roleMeta}</span>}
                          {(primary.contactNumber || primary.email) && (
                            <div className={styles.contactLinks}>
                              {primary.contactNumber && (
                                <span className={styles.inlineMeta}>
                                  <Phone size={12} aria-hidden="true" />
                                  {primary.contactNumber}
                                </span>
                              )}
                              {primary.email && (
                                <a
                                  href={`mailto:${primary.email}`}
                                  className={styles.contactLink}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Mail size={12} aria-hidden="true" />
                                  {primary.email}
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {includeDealFields ? (
                        <>
                          <td className={styles.monthCell}>
                            {rec.contactDate ? (
                              <div className={styles.monthDateStack}>
                                <span>{formatContactDate(rec.contactDate)}</span>
                                <span className={styles.muted}>
                                  {formatYearMonth(rec.monthOfContact || rec.contactDate.slice(0, 7))}
                                </span>
                              </div>
                            ) : (
                              formatYearMonth(rec.monthOfContact) || rec.monthOfContact || '—'
                            )}
                          </td>
                          <td>
                            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          </td>
                        </>
                      ) : (
                        <td>
                          <Badge tone="neutral">
                            <Users size={12} aria-hidden="true" />
                            {totalContacts}
                          </Badge>
                        </td>
                      )}

                      <td onClick={(e) => e.stopPropagation()}>
                        <div className={styles.rowActions}>
                          <IconButton
                            icon={Eye}
                            label={`View ${recordName}`}
                            variant="ghost"
                            size={15}
                            onClick={() => setSelectedRecord(rec)}
                          />
                          <IconButton
                            icon={Pencil}
                            label={`Edit ${recordName}`}
                            variant="ghost"
                            size={15}
                            onClick={() => handleEdit(rec)}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Delete ${recordName}`}
                            variant="ghost"
                            size={15}
                            className={styles.deleteBtn}
                            onClick={() => setPendingDelete(rec)}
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

      <LeadDetailDialog
        lead={selectedRecord}
        organizationName={selectedRecord ? resolveOrgName(selectedRecord) : ''}
        organizations={organizations}
        includeDealFields={includeDealFields}
        includeServiceField={includeServiceField}
        singularLabel={singularLabel}
        onClose={() => setSelectedRecord(null)}
        onEdit={handleEdit}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${singularLabel}`}
        message={`Remove “${getCrmRecordName(pendingDelete) || `this ${singularLabel}`}” from ${title}?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default CrmRecordsPage
