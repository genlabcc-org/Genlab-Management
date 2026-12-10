import { isValidEmail } from '../../utils/validators.js'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

export function getCrmRecordName(record) {
  return String(record?.companyName || record?.clientName || '').trim()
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

export function emptyLeadForm({ includeServiceField = false } = {}) {
  return {
    organizationId: '',
    clientName: '',
    ...(includeServiceField ? { service: '' } : {}),
    contacts: [emptyLeadContact()],
  }
}

export function leadToFormValues(record, { includeServiceField = false } = {}) {
  if (!record) return emptyLeadForm({ includeServiceField })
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
  }
}

export function validateLeadForm(
  values,
  { requireOrganization = false, includeServiceField = false } = {},
) {
  const errors = {}

  if (requireOrganization && !values.organizationId) {
    errors.organizationId = 'Select an organization.'
  }

  if (!values.clientName.trim()) {
    errors.clientName = 'Client name is required.'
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

  return errors
}

export function buildLeadPayload(
  values,
  organizations = [],
  { includeServiceField = false } = {},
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

  return {
    ...(selectedOrg ? { organizationId: selectedOrg.id, organization: selectedOrg.name } : {}),
    clientName: values.clientName.trim(),
    ...(includeServiceField ? { service: String(values.service || '').trim() } : {}),
    primaryContact: contacts[0] || {
      name: '',
      contactNumber: '',
      email: '',
      designation: '',
      department: '',
    },
    contacts,
  }
}
