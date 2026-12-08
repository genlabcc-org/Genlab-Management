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

export function emptyLeadForm({ includeDealFields = false } = {}) {
  return {
    organizationId: '',
    clientName: '',
    contacts: [emptyLeadContact()],
    ...(includeDealFields
      ? {
          monthOfContact: currentYearMonth(),
          status: 'New',
        }
      : {}),
  }
}

export function leadToFormValues(record, { includeDealFields = false } = {}) {
  if (!record) return emptyLeadForm({ includeDealFields })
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
    contacts,
    ...(includeDealFields
      ? {
          monthOfContact: MONTH_PATTERN.test(record.monthOfContact || '')
            ? record.monthOfContact
            : currentYearMonth(),
          status: LEAD_STATUSES.some((s) => s.value === record.status) ? record.status : 'New',
        }
      : {}),
  }
}

export function validateLeadForm(
  values,
  { requireOrganization = false, includeDealFields = false } = {},
) {
  const errors = {}

  if (requireOrganization && !values.organizationId) {
    errors.organizationId = 'Select an organization.'
  }

  if (!values.clientName.trim()) {
    errors.clientName = includeDealFields ? 'Company name is required.' : 'Client name is required.'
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

    if (!values.status) {
      errors.status = 'Select a deal status.'
    }
  }

  return errors
}

export function buildLeadPayload(values, organizations = [], { includeDealFields = false } = {}) {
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

  return {
    ...(selectedOrg ? { organizationId: selectedOrg.id, organization: selectedOrg.name } : {}),
    clientName: recordName,
    ...(includeDealFields ? { companyName: recordName } : {}),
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
          monthOfContact: values.monthOfContact,
          status: values.status,
        }
      : {}),
  }
}
