import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, RotateCcw } from 'lucide-react'
import { createClient } from '../../services/db/clientsService.js'
import { firestoreMessage } from '../../utils/firestoreError.js'
import { isValidEmail } from '../../utils/validators.js'
import Button from '../../components/common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import styles from './ClientOnboardingPage.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/
const SERVICE_TYPES = ['Software', 'Marketing']

function emptyForm() {
  const now = new Date()
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return {
    clientName: '',
    serviceType: 'Software',
    projectName: '',
    onboardedAt: `${date}T${time}`,
    place: '',
    contactNumber: '',
    email: '',
  }
}

function validate(values) {
  const errors = {}
  if (!values.clientName.trim()) errors.clientName = 'Client name is required.'
  if (!values.serviceType) errors.serviceType = 'Choose a service type.'
  if (!values.projectName.trim()) errors.projectName = 'Project name is required.'
  if (!values.onboardedAt) errors.onboardedAt = 'Onboarded date and time is required.'
  if (!values.place.trim()) errors.place = 'Place is required.'
  if (!values.contactNumber.trim()) errors.contactNumber = 'Contact number is required.'
  else if (!PHONE_PATTERN.test(values.contactNumber.trim())) {
    errors.contactNumber = 'Enter a valid contact number.'
  }
  if (!values.email.trim()) errors.email = 'Email ID is required.'
  else if (!isValidEmail(values.email)) errors.email = 'Enter a valid email address.'
  return errors
}

function ClientOnboardingPage() {
  const navigate = useNavigate()
  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  const handleChange = (event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const handleReset = () => {
    setValues(emptyForm())
    setErrors({})
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return

    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSaving(true)
    try {
      const created = await createClient({
        company: values.clientName.trim(),
        name: values.clientName.trim(),
        clientName: values.clientName.trim(),
        serviceType: values.serviceType,
        projectName: values.projectName.trim(),
        onboardedAt: values.onboardedAt,
        place: values.place.trim(),
        phone: values.contactNumber.trim(),
        contactNumber: values.contactNumber.trim(),
        email: values.email.trim().toLowerCase(),
      })
      setToast(`${created.clientName || created.company} onboarded successfully.`)
      handleReset()
    } catch (err) {
      setToast({ text: firestoreMessage(err), tone: 'error' })
    }
    setSaving(false)
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Client Onboarding"
        subtitle="Register a new client and its onboarding details."
        actions={
          <Button variant="surface" onClick={() => navigate('/clients')}>
            View all clients
          </Button>
        }
      />

      <form onSubmit={handleSubmit} noValidate className={styles.formCard}>
        <div>
          <h2 className={styles.sectionTitle}>Client &amp; Project Information</h2>
          <div className={styles.grid}>
            <FormField label="Client Name" htmlFor="client-name" error={errors.clientName} required>
              <TextInput
                id="client-name"
                name="clientName"
                placeholder="Enter client name"
                value={values.clientName}
                onChange={handleChange}
                invalid={Boolean(errors.clientName)}
              />
            </FormField>

            <FormField label="Service Type" htmlFor="client-serviceType" error={errors.serviceType} required>
              <SelectInput
                id="client-serviceType"
                name="serviceType"
                value={values.serviceType}
                onChange={handleChange}
                options={SERVICE_TYPES}
                invalid={Boolean(errors.serviceType)}
              />
            </FormField>

            <FormField label="Project Name" htmlFor="client-projectName" error={errors.projectName} required>
              <TextInput
                id="client-projectName"
                name="projectName"
                placeholder="Enter project name"
                value={values.projectName}
                onChange={handleChange}
                invalid={Boolean(errors.projectName)}
              />
            </FormField>

            <FormField
              label="Onboarded Date & Time"
              htmlFor="client-onboardedAt"
              error={errors.onboardedAt}
              required
            >
              <TextInput
                id="client-onboardedAt"
                name="onboardedAt"
                type="datetime-local"
                value={values.onboardedAt}
                onChange={handleChange}
                invalid={Boolean(errors.onboardedAt)}
              />
            </FormField>

            <FormField label="Place" htmlFor="client-place" error={errors.place} required>
              <TextInput
                id="client-place"
                name="place"
                placeholder="Enter place"
                value={values.place}
                onChange={handleChange}
                invalid={Boolean(errors.place)}
              />
            </FormField>

            <FormField
              label="Contact Number"
              htmlFor="client-contactNumber"
              error={errors.contactNumber}
              required
            >
              <TextInput
                id="client-contactNumber"
                name="contactNumber"
                type="tel"
                placeholder="+91 98765 43210"
                value={values.contactNumber}
                onChange={handleChange}
                invalid={Boolean(errors.contactNumber)}
              />
            </FormField>

            <FormField label="Email ID" htmlFor="client-email" error={errors.email} required>
              <TextInput
                id="client-email"
                name="email"
                type="email"
                placeholder="client@company.com"
                value={values.email}
                onChange={handleChange}
                invalid={Boolean(errors.email)}
              />
            </FormField>
          </div>
        </div>

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            Reset form
          </Button>
          <Button type="submit" icon={Building2} disabled={saving}>
            {saving ? 'Onboarding…' : 'Complete onboarding'}
          </Button>
        </footer>
      </form>

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ClientOnboardingPage
