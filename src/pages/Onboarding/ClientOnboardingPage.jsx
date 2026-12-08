import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Building2, Mail, RotateCcw } from 'lucide-react'
import { useClients, useDeals } from '../../hooks/useCollections.js'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { createClient, updateClient } from '../../services/db/clientsService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import Button from '../../components/common/Button/Button.jsx'
import { SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import {
  buildClientPayload,
  buildDisplayNameSuggestions,
  clientToFormValues,
  CURRENCIES,
  CUSTOMER_TYPES,
  emptyContactPerson,
  emptyCustomerForm,
  LANGUAGES,
  SALUTATIONS,
  tabForErrorKey,
  validateCustomerForm,
} from './customerOnboardingConstants.js'
import {
  CompanyNameCombobox,
  DisplayNameCombobox,
  FieldRow,
  PhoneSplitInput,
} from './CustomerFormControls.jsx'
import CustomerTabPanels from './CustomerTabPanels.jsx'
import styles from './ClientOnboardingPage.module.css'

function fieldIdForErrorKey(key) {
  if (key === 'organizationId') return 'cust-organization'
  if (key === 'displayName') return 'cust-displayName'
  if (key === 'email') return 'cust-email'
  if (key === 'workPhone') return 'cust-workPhone'
  if (key === 'mobile') return 'cust-mobile'
  if (key === 'pan') return 'cust-pan'
  const match = /^contact(Email|Mobile)_(\d+)$/.exec(key)
  if (match) {
    const [, field, index] = match
    const map = { Email: 'email', Mobile: 'mobile' }
    return `cp-${map[field]}-${index}`
  }
  return null
}

function ClientOnboardingPage() {
  const { id: editId } = useParams()
  const isEditMode = Boolean(editId)
  const navigate = useNavigate()
  const { clients } = useClients()
  const { deals, loading: dealsLoading } = useDeals()
  const { organizations, loading: orgsLoading, error: orgsError } = useOrganizations()
  const editingClient = useMemo(
    () => (editId ? clients.find((c) => c.id === editId) || null : null),
    [editId, clients],
  )
  const [values, setValues] = useState(emptyCustomerForm)
  const [loadedEditId, setLoadedEditId] = useState(null)
  const [errors, setErrors] = useState({})
  const [activeTab, setActiveTab] = useState('other-details')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  if (isEditMode && editingClient && loadedEditId !== editingClient.id) {
    setLoadedEditId(editingClient.id)
    setValues(clientToFormValues(editingClient))
    setErrors({})
  } else if (!isEditMode && loadedEditId !== null) {
    setLoadedEditId(null)
    setValues(emptyCustomerForm())
    setErrors({})
  }

  const organizationOptions = useMemo(
    () =>
      organizations.map((org) => ({
        value: org.id,
        label: org.name,
        sublabel: org.location || '',
      })),
    [organizations],
  )

  const dealCompanyOptions = useMemo(() => {
    const orgMap = new Map(organizations.map((o) => [o.id, o.name]))
    const sorted = [...deals].sort((a, b) => {
      if (!values.organizationId) return 0
      const aMatch = a.organizationId === values.organizationId ? 0 : 1
      const bMatch = b.organizationId === values.organizationId ? 0 : 1
      return aMatch - bMatch
    })
    const seen = new Set()
    const options = []
    sorted.forEach((deal) => {
      const name = String(deal.companyName || deal.clientName || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      const orgName = (deal.organizationId && orgMap.get(deal.organizationId)) || deal.organization || ''
      options.push({
        value: name,
        label: name,
        sublabel: [orgName, deal.status].filter(Boolean).join(' · '),
      })
    })
    return options
  }, [deals, organizations, values.organizationId])

  const displayNameOptions = useMemo(
    () =>
      buildDisplayNameSuggestions({
        salutation: values.salutation,
        firstName: values.firstName,
        lastName: values.lastName,
        companyName: values.companyName,
      }),
    [values.salutation, values.firstName, values.lastName, values.companyName],
  )

  const handleChange = useCallback((event) => {
    const { name, value, type, checked } = event.target
    const nextValue = type === 'checkbox' ? checked : value
    setValues((prev) => ({ ...prev, [name]: nextValue }))
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev))
  }, [])

  const handleCompanyNameChange = useCallback(
    (event) => {
      const nextValue = event.target.value
      const trimmed = nextValue.trim()
      const matchedDeal = trimmed
        ? deals.find(
            (d) =>
              String(d.companyName || d.clientName || '')
                .trim()
                .toLowerCase() === trimmed.toLowerCase(),
          )
        : null
      const matchedOrgId =
        matchedDeal?.organizationId &&
        organizations.some((o) => o.id === matchedDeal.organizationId)
          ? matchedDeal.organizationId
          : ''

      setValues((prev) => ({
        ...prev,
        companyName: nextValue,
        organizationId: prev.organizationId || matchedOrgId,
      }))
      setErrors((prev) => {
        if (!prev.companyName && !(matchedOrgId && prev.organizationId)) return prev
        return {
          ...prev,
          ...(prev.companyName ? { companyName: undefined } : {}),
          ...(matchedOrgId && prev.organizationId ? { organizationId: undefined } : {}),
        }
      })
    },
    [deals, organizations],
  )

  const handleAddressChange = useCallback((scope, field, value) => {
    setValues((prev) => ({
      ...prev,
      [scope]: { ...prev[scope], [field]: value },
    }))
  }, [])

  const handleCopyBillingToShipping = useCallback(() => {
    setValues((prev) => ({
      ...prev,
      shippingAddress: { ...prev.billingAddress },
    }))
  }, [])

  const handleContactChange = useCallback((index, field, value) => {
    setValues((prev) => ({
      ...prev,
      contactPersons: prev.contactPersons.map((p, i) =>
        i === index ? { ...p, [field]: value } : p,
      ),
    }))
    const errKeyMap = {
      email: `contactEmail_${index}`,
      mobile: `contactMobile_${index}`,
    }
    const errKey = errKeyMap[field]
    if (errKey) {
      setErrors((prev) => (prev[errKey] ? { ...prev, [errKey]: undefined } : prev))
    }
  }, [])

  const handleAddContactPerson = useCallback(() => {
    setValues((prev) => ({
      ...prev,
      contactPersons: [...prev.contactPersons, emptyContactPerson()],
    }))
  }, [])

  const handleRemoveContactPerson = useCallback((id) => {
    setValues((prev) => ({
      ...prev,
      contactPersons: prev.contactPersons.filter((p) => p.id !== id),
    }))
    setErrors({})
  }, [])

  const handleReset = () => {
    setValues(isEditMode && editingClient ? clientToFormValues(editingClient) : emptyCustomerForm())
    setErrors({})
    setActiveTab('other-details')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return

    const nextErrors = validateCustomerForm(values, {
      requireOrganization: organizationOptions.length > 0,
    })
    setErrors(nextErrors)

    const errorKeys = Object.keys(nextErrors)
    if (errorKeys.length) {
      const firstKey = errorKeys[0]
      const targetTab = tabForErrorKey(firstKey)
      if (targetTab) setActiveTab(targetTab)
      const targetId = fieldIdForErrorKey(firstKey)
      if (targetId) {
        requestAnimationFrame(() => document.getElementById(targetId)?.focus())
      }
      return
    }

    setSaving(true)
    try {
      const payload = buildClientPayload(values, organizations)
      if (isEditMode && editId) {
        await updateClient(editId, payload)
        setToast(`${payload.displayName || payload.company} updated successfully.`)
        navigate('/clients')
      } else {
        const created = await createClient(payload)
        setToast(`${created.displayName || created.company} onboarded successfully.`)
        handleReset()
      }
    } catch (err) {
      setToast({ text: dbErrorMessage(err), tone: 'error' })
    }
    setSaving(false)
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title={isEditMode ? 'Edit Customer' : 'Customer Onboarding'}
        subtitle={
          isEditMode
            ? 'Update customer contact, organization, billing, and portal details.'
            : 'Register a new customer with contact, billing, and portal details.'
        }
        actions={
          <Button variant="surface" onClick={() => navigate('/clients')}>
            View all customers
          </Button>
        }
      />

      <form onSubmit={handleSubmit} noValidate className={styles.formCard}>
        <div className={styles.rowsStack}>
          {/* Organization */}
          <FieldRow
            label="Organization"
            htmlFor="cust-organization"
            required={organizationOptions.length > 0}
            info="Assign this customer to the organization that manages their account."
            error={errors.organizationId || orgsError}
            errorId="cust-organization-error"
          >
            <SelectInput
              id="cust-organization"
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
              aria-describedby={errors.organizationId ? 'cust-organization-error' : undefined}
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

          {/* Customer Type */}
          <FieldRow
            label="Customer Type"
            info="Select Business for organizations, Individual for standalone customers, or Edutech for educational partners."
            asFieldset
          >
            <div className={styles.radioGroup}>
              {CUSTOMER_TYPES.map((typeOption) => (
                <label
                  key={typeOption.value}
                  htmlFor={`cust-type-${typeOption.value}`}
                  className={styles.radioOption}
                >
                  <input
                    id={`cust-type-${typeOption.value}`}
                    name="customerType"
                    type="radio"
                    value={typeOption.value}
                    checked={values.customerType === typeOption.value}
                    onChange={handleChange}
                    className={styles.radioInput}
                  />
                  <span>{typeOption.label}</span>
                </label>
              ))}
            </div>
          </FieldRow>

          {/* Primary Contact */}
          <FieldRow
            label="Primary Contact"
            info="Primary point of contact for customer communication and invoices."
            asFieldset
          >
            <div className={styles.contactNameRow}>
              <SelectInput
                id="cust-salutation"
                name="salutation"
                aria-label="Salutation"
                value={values.salutation}
                onChange={handleChange}
                options={SALUTATIONS}
                placeholder="Salutation"
              />
              <TextInput
                id="cust-firstName"
                name="firstName"
                aria-label="First Name"
                autoComplete="given-name"
                placeholder="First Name"
                value={values.firstName}
                onChange={handleChange}
              />
              <TextInput
                id="cust-lastName"
                name="lastName"
                aria-label="Last Name"
                autoComplete="family-name"
                placeholder="Last Name"
                value={values.lastName}
                onChange={handleChange}
              />
            </div>
          </FieldRow>

          {/* Company Name */}
          <FieldRow
            label="Company Name"
            htmlFor="cust-companyName"
            info="Select a saved deal company name or type a custom company name."
          >
            <CompanyNameCombobox
              id="cust-companyName"
              name="companyName"
              value={values.companyName}
              options={dealCompanyOptions}
              onChange={handleCompanyNameChange}
              placeholder={
                dealsLoading
                  ? 'Loading saved deals…'
                  : dealCompanyOptions.length
                    ? 'Select from saved deals or enter company name'
                    : 'Enter company name'
              }
              emptyMessage={
                dealsLoading
                  ? 'Loading saved deals…'
                  : 'No saved deals yet — type a company name above'
              }
            />
          </FieldRow>

          {/* Display Name* */}
          <FieldRow
            label="Display Name"
            htmlFor="cust-displayName"
            required
            info="Name displayed on invoices, estimates, and customer directories."
            error={errors.displayName}
            errorId="cust-displayName-error"
          >
            <DisplayNameCombobox
              id="cust-displayName"
              name="displayName"
              value={values.displayName}
              options={displayNameOptions}
              onChange={handleChange}
              invalid={Boolean(errors.displayName)}
              errorId="cust-displayName-error"
            />
          </FieldRow>

          {/* Currency */}
          <FieldRow label="Currency" htmlFor="cust-currency">
            <SelectInput
              id="cust-currency"
              name="currency"
              value={values.currency}
              onChange={handleChange}
              options={CURRENCIES}
            />
          </FieldRow>

          {/* Email Address */}
          <FieldRow
            label="Email Address"
            htmlFor="cust-email"
            info="Primary email address used for sending invoices and notifications."
            error={errors.email}
          >
            <div className={`${styles.iconInputWrap} ${errors.email ? styles.controlInvalid : ''}`}>
              <Mail size={16} className={styles.inputLeadIcon} aria-hidden="true" />
              <input
                id="cust-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="customer@company.com"
                value={values.email}
                onChange={handleChange}
                aria-invalid={Boolean(errors.email) || undefined}
                className={styles.iconInput}
              />
            </div>
          </FieldRow>

          {/* Phone */}
          <FieldRow
            label="Phone"
            info="Enter office work phone and mobile numbers with country code."
            error={errors.workPhone || errors.mobile}
            asFieldset
          >
            <div className={styles.phonePair}>
              <PhoneSplitInput
                id="cust-workPhone"
                codeName="workPhoneCode"
                numberName="workPhone"
                codeValue={values.workPhoneCode}
                numberValue={values.workPhone}
                placeholder="Work Phone"
                autoComplete="tel-national"
                onChange={handleChange}
                invalid={Boolean(errors.workPhone)}
                ariaLabel="Work phone"
              />
              <PhoneSplitInput
                id="cust-mobile"
                codeName="mobileCode"
                numberName="mobile"
                codeValue={values.mobileCode}
                numberValue={values.mobile}
                placeholder="Mobile"
                autoComplete="tel-national"
                onChange={handleChange}
                invalid={Boolean(errors.mobile)}
                ariaLabel="Mobile"
              />
            </div>
          </FieldRow>

          {/* Customer Language */}
          <FieldRow
            label="Customer Language"
            htmlFor="cust-language"
            info="Preferred language for customer portal and communications."
          >
            <SelectInput
              id="cust-language"
              name="language"
              value={values.language}
              onChange={handleChange}
              options={LANGUAGES}
            />
          </FieldRow>
        </div>

        <CustomerTabPanels
          activeTab={activeTab}
          onTabChange={setActiveTab}
          values={values}
          errors={errors}
          onChange={handleChange}
          onAddressChange={handleAddressChange}
          onCopyBillingToShipping={handleCopyBillingToShipping}
          onContactChange={handleContactChange}
          onAddContactPerson={handleAddContactPerson}
          onRemoveContactPerson={handleRemoveContactPerson}
        />

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            {isEditMode ? 'Revert changes' : 'Reset form'}
          </Button>
          <Button type="submit" icon={Building2} disabled={saving}>
            {saving ? 'Saving…' : isEditMode ? 'Update customer' : 'Save customer'}
          </Button>
        </footer>
      </form>

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ClientOnboardingPage
