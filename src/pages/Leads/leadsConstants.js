import { formatDate, toISODate } from '../../utils/date.js'
import { isValidEmail } from '../../utils/validators.js'

export const LEAD_STATUSES = [
  { value: 'New', label: 'New', tone: 'info' },
  { value: 'Contacted', label: 'Contacted', tone: 'purple' },
  { value: 'Qualified', label: 'Qualified', tone: 'primary' },
  { value: 'Proposal Sent', label: 'Proposal Sent', tone: 'warning' },
  { value: 'Negotiation', label: 'Negotiation', tone: 'warning' },
  { value: 'Won', label: 'Won', tone: 'success' },
  { value: 'Lost', label: 'Lost', tone: 'danger' },
]

export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
export const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

export function leadStatusMeta(status) {
  return LEAD_STATUSES.find((s) => s.value === status) || LEAD_STATUSES[0]
}

export function getCrmRecordName(record) {
  return String(record?.companyName || record?.clientName || '').trim()
}

export function currentYearMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function formatYearMonth(ym) {
  if (!ym || !MONTH_PATTERN.test(ym)) return ''
  const [year, month] = ym.split('-')
  return `${MONTHS_SHORT[Number(month) - 1]} ${year}`
}

export function formatContactDate(iso) {
  return DATE_PATTERN.test(iso || '') ? formatDate(iso) : ''
}

export function emptyLeadContact() {
  return {
    id: crypto.randomUUID(),
    name: '',
    contactNumber: '',
    email: '',
    designation: '',
    department: '',
  }
}

export function emptyLeadForm({ includeDealFields = false, includeServiceField = false } = {}) {
  return {
    organizationId: '',
    clientName: '',
    ...(includeServiceField ? { service: '' } : {}),
    contacts: [emptyLeadContact()],
    ...(includeDealFields
      ? {
          monthOfContact: currentYearMonth(),
          contactDate: toISODate(),
          status: 'New',
        }
      : {}),
  }
}

export function leadToFormValues(
  record,
  { includeDealFields = false, includeServiceField = false } = {},
) {
  if (!record) return emptyLeadForm({ includeDealFields, includeServiceField })
  const rawContacts =
    Array.isArray(record.contacts) && record.contacts.length
      ? record.contacts
      : record.primaryContact
        ? [record.primaryContact]
        : []

  const contacts = rawContacts.length
    ? rawContacts.map((c) => ({
        id: c.id || crypto.randomUUID(),
        name: c.name || '',
        contactNumber: c.contactNumber || c.phone || c.mobile || '',
        email: c.email || '',
        designation: c.designation || '',
        department: c.department || '',
      }))
    : [emptyLeadContact()]

  return {
    organizationId: record.organizationId || '',
    clientName: getCrmRecordName(record),
    ...(includeServiceField ? { service: String(record.service || '').trim() } : {}),
    contacts,
    ...(includeDealFields
      ? {
          contactDate: DATE_PATTERN.test(record.contactDate || '') ? record.contactDate : '',
          monthOfContact: MONTH_PATTERN.test(record.monthOfContact || '')
            ? record.monthOfContact
            : DATE_PATTERN.test(record.contactDate || '')
              ? record.contactDate.slice(0, 7)
              : currentYearMonth(),
          status: LEAD_STATUSES.some((s) => s.value === record.status) ? record.status : 'New',
        }
      : {}),
  }
}

export function validateLeadForm(
  values,
  { requireOrganization = false, includeDealFields = false, includeServiceField = false } = {},
) {
  const errors = {}

  if (requireOrganization && !values.organizationId) {
    errors.organizationId = 'Select an organization.'
  }

  if (!values.clientName.trim()) {
    errors.clientName = includeDealFields ? 'Company name is required.' : 'Client name is required.'
  }

  if (includeServiceField && !String(values.service || '').trim()) {
    errors.service = 'Select a service.'
  }

  const primary = values.contacts[0]
  if (!primary?.name?.trim()) {
    errors.contactName_0 = 'Primary contact name is required.'
  }

  values.contacts.forEach((contact, index) => {
    if (contact.contactNumber.trim() && !PHONE_PATTERN.test(contact.contactNumber.trim())) {
      errors[`contactNumber_${index}`] = 'Enter a valid contact number.'
    }
    if (contact.email.trim() && !isValidEmail(contact.email)) {
      errors[`contactEmail_${index}`] = 'Enter a valid email address.'
    }
  })

  if (includeDealFields) {
    if (!values.monthOfContact || !MONTH_PATTERN.test(values.monthOfContact)) {
      errors.monthOfContact = 'Select month of contact.'
    }

    if (values.contactDate && !DATE_PATTERN.test(values.contactDate)) {
      errors.contactDate = 'Select a valid contact date.'
    }

    if (!values.status) {
      errors.status = 'Select a deal status.'
    }
  }

  return errors
}

export function buildLeadPayload(
  values,
  organizations = [],
  { includeDealFields = false, includeServiceField = false } = {},
) {
  const selectedOrg = organizations.find((o) => o.id === values.organizationId) || null
  const contacts = values.contacts
    .map((c) => ({
      name: c.name.trim(),
      contactNumber: c.contactNumber.trim(),
      email: c.email.trim().toLowerCase(),
      designation: c.designation.trim(),
      department: c.department.trim(),
    }))
    .filter((c) => c.name || c.contactNumber || c.email || c.designation || c.department)

  const recordName = values.clientName.trim()

  const cleanContactDate =
    includeDealFields && DATE_PATTERN.test(values.contactDate || '') ? values.contactDate : ''
  const cleanMonth =
    includeDealFields && cleanContactDate ? cleanContactDate.slice(0, 7) : values.monthOfContact

  return {
    ...(selectedOrg ? { organizationId: selectedOrg.id, organization: selectedOrg.name } : {}),
    clientName: recordName,
    ...(includeDealFields ? { companyName: recordName } : {}),
    ...(includeServiceField ? { service: String(values.service || '').trim() } : {}),
    primaryContact: contacts[0] || {
      name: '',
      contactNumber: '',
      email: '',
      designation: '',
      department: '',
    },
    contacts,
    ...(includeDealFields
      ? {
          monthOfContact: cleanMonth,
          contactDate: cleanContactDate,
          status: values.status,
        }
      : {}),
  }
}
