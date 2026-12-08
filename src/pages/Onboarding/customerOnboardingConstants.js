import { isValidEmail } from '../../utils/validators.js'

export const CUSTOMER_TYPES = [
  { value: 'business', label: 'Business', tone: 'purple' },
  { value: 'individual', label: 'Individual', tone: 'info' },
  { value: 'edutech', label: 'Edutech', tone: 'warning' },
]

export function normalizeCustomerType(value) {
  return CUSTOMER_TYPES.some((t) => t.value === value) ? value : 'business'
}

export function customerTypeMeta(value) {
  return CUSTOMER_TYPES.find((t) => t.value === value) || CUSTOMER_TYPES[0]
}

export const SALUTATIONS = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.']

export const CURRENCIES = [
  { value: 'INR', label: 'INR - Indian Rupee' },
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'GBP', label: 'GBP - British Pound' },
  { value: 'AED', label: 'AED - UAE Dirham' },
  { value: 'SGD', label: 'SGD - Singapore Dollar' },
]

export const COUNTRY_CODES = [
  { value: '+91', label: '+91' },
  { value: '+1', label: '+1' },
  { value: '+44', label: '+44' },
  { value: '+971', label: '+971' },
  { value: '+65', label: '+65' },
  { value: '+61', label: '+61' },
]

export const LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Malayalam',
  'Telugu',
  'Kannada',
  'Arabic',
  'French',
  'Spanish',
]

export const PAYMENT_TERMS = [
  'Due on Receipt',
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
  'Due end of the month',
  'Due end of next month',
]

export const COUNTRIES = [
  'India',
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Singapore',
  'Australia',
  'Canada',
  'Other',
]

export const CUSTOMER_TABS = [
  { id: 'other-details', label: 'Other Details' },
  { id: 'address', label: 'Address' },
  { id: 'contact-persons', label: 'Contact Persons' },
]

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/
const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/

export function emptyAddress() {
  return {
    attention: '',
    country: 'India',
    street1: '',
    street2: '',
    city: '',
    state: '',
    pinCode: '',
    phone: '',
  }
}

export function emptyContactPerson() {
  return {
    id: crypto.randomUUID(),
    salutation: '',
    firstName: '',
    lastName: '',
    email: '',
    workPhone: '',
    mobile: '',
  }
}

export function emptyCustomerForm() {
  return {
    organizationId: '',
    customerType: 'business',
    salutation: '',
    firstName: '',
    lastName: '',
    companyName: '',
    displayName: '',
    currency: 'INR',
    email: '',
    workPhoneCode: '+91',
    workPhone: '',
    mobileCode: '+91',
    mobile: '',
    language: 'English',
    pan: '',
    paymentTerms: 'Due on Receipt',
    enablePortal: false,
    billingAddress: emptyAddress(),
    shippingAddress: emptyAddress(),
    contactPersons: [emptyContactPerson()],
  }
}

export function clientToFormValues(client) {
  if (!client) return emptyCustomerForm()
  const base = emptyCustomerForm()
  const contacts = Array.isArray(client.contactPersons) && client.contactPersons.length
    ? client.contactPersons.map((p) => ({
        id: p.id || crypto.randomUUID(),
        salutation: p.salutation || '',
        firstName: p.firstName || '',
        lastName: p.lastName || '',
        email: p.email || '',
        workPhone: p.workPhone || '',
        mobile: p.mobile || '',
      }))
    : [emptyContactPerson()]

  return {
    ...base,
    organizationId: client.organizationId || '',
    customerType: normalizeCustomerType(client.customerType),
    salutation: client.primaryContact?.salutation || '',
    firstName: client.primaryContact?.firstName ?? (client.primaryContact ? '' : client.name || ''),
    lastName: client.primaryContact?.lastName || '',
    companyName: client.companyName ?? client.company ?? '',
    displayName: client.displayName || client.clientName || client.company || client.name || '',
    currency: client.currency || 'INR',
    email: client.email || '',
    workPhoneCode: client.workPhone?.code || '+91',
    workPhone: client.workPhone?.number ?? (!client.workPhone && !client.mobile ? client.phone || '' : ''),
    mobileCode: client.mobile?.code || '+91',
    mobile: client.mobile?.number || '',
    language: client.language || 'English',
    pan: client.otherDetails?.pan || '',
    paymentTerms: client.otherDetails?.paymentTerms || 'Due on Receipt',
    enablePortal: Boolean(client.otherDetails?.enablePortal),
    billingAddress: { ...emptyAddress(), ...(client.billingAddress || {}) },
    shippingAddress: { ...emptyAddress(), ...(client.shippingAddress || {}) },
    contactPersons: contacts,
  }
}

export function buildDisplayNameSuggestions({ salutation, firstName, lastName, companyName }) {
  const f = firstName.trim()
  const l = lastName.trim()
  const s = salutation.trim()
  const c = companyName.trim()

  const candidates = [
    c,
    [f, l].filter(Boolean).join(' '),
    [s, f, l].filter(Boolean).join(' '),
    f && l ? `${l}, ${f}` : '',
  ]

  return [...new Set(candidates.map((v) => v.trim()).filter(Boolean))]
}

export function validateCustomerForm(values, { requireOrganization = false } = {}) {
  const errors = {}

  if (requireOrganization && !values.organizationId) {
    errors.organizationId = 'Select an organization.'
  }

  if (!values.displayName.trim()) {
    errors.displayName = 'Display name is required.'
  }

  if (values.email.trim() && !isValidEmail(values.email)) {
    errors.email = 'Enter a valid email address.'
  }

  if (values.workPhone.trim() && !PHONE_PATTERN.test(values.workPhone.trim())) {
    errors.workPhone = 'Enter a valid work phone number.'
  }

  if (values.mobile.trim() && !PHONE_PATTERN.test(values.mobile.trim())) {
    errors.mobile = 'Enter a valid mobile number.'
  }

  if (values.pan.trim() && !PAN_PATTERN.test(values.pan.trim().toUpperCase())) {
    errors.pan = 'Enter a valid 10-character PAN (e.g. ABCDE1234F).'
  }

  values.contactPersons.forEach((person, index) => {
    if (person.email.trim() && !isValidEmail(person.email)) {
      errors[`contactEmail_${index}`] = 'Enter a valid contact email address.'
    }
    if (person.workPhone.trim() && !PHONE_PATTERN.test(person.workPhone.trim())) {
      errors[`contactWorkPhone_${index}`] = 'Enter a valid work phone.'
    }
    if (person.mobile.trim() && !PHONE_PATTERN.test(person.mobile.trim())) {
      errors[`contactMobile_${index}`] = 'Enter a valid mobile number.'
    }
  })

  return errors
}

export function tabForErrorKey(errorKey) {
  if (errorKey === 'pan') return 'other-details'
  if (errorKey.startsWith('contact')) return 'contact-persons'
  return null
}

function formatPhone(code, number) {
  const trimmed = number.trim()
  return trimmed ? `${code} ${trimmed}` : ''
}

export function buildClientPayload(values, organizations = []) {
  const selectedOrg = organizations.find((o) => o.id === values.organizationId) || null
  const displayName = values.displayName.trim()
  const companyName = values.companyName.trim()
  const primaryFullName = [values.salutation, values.firstName.trim(), values.lastName.trim()]
    .filter(Boolean)
    .join(' ')
  const workPhoneFull = formatPhone(values.workPhoneCode, values.workPhone)
  const mobileFull = formatPhone(values.mobileCode, values.mobile)

  const contactPersons = values.contactPersons
    .map((p) => ({
      salutation: p.salutation.trim(),
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
      email: p.email.trim().toLowerCase(),
      workPhone: p.workPhone.trim(),
      mobile: p.mobile.trim(),
    }))
    .filter((p) => p.firstName || p.lastName || p.email || p.workPhone || p.mobile)

  return {
    // Top-level compatibility fields used by dashboard cards and project assignment
    company: companyName || displayName,
    name: primaryFullName || displayName,
    clientName: displayName,
    phone: workPhoneFull || mobileFull,
    email: values.email.trim().toLowerCase(),
    ...(selectedOrg ? { organizationId: selectedOrg.id, organization: selectedOrg.name } : {}),

    // Structured customer onboarding data
    customerType: values.customerType,
    primaryContact: {
      salutation: values.salutation,
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
    },
    companyName,
    displayName,
    currency: values.currency,
    workPhone: { code: values.workPhoneCode, number: values.workPhone.trim() },
    mobile: { code: values.mobileCode, number: values.mobile.trim() },
    language: values.language,
    otherDetails: {
      pan: values.pan.trim().toUpperCase(),
      paymentTerms: values.paymentTerms,
      enablePortal: Boolean(values.enablePortal),
    },
    billingAddress: values.billingAddress,
    shippingAddress: values.shippingAddress,
    contactPersons,
  }
}
