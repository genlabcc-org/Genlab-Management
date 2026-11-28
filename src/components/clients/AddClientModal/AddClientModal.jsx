import { Building2 } from 'lucide-react'
import { createClient } from '../../../services/db/clientsService.js'
import { useFormState } from '../../../hooks/useFormState.js'
import { firestoreMessage } from '../../../utils/firestoreError.js'
import { isValidEmail } from '../../../utils/validators.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from '../../../styles/forms.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/
const EMPTY = { company: '', name: '', email: '', phone: '' }

function validate(values) {
  const errors = {}
  if (!values.company.trim()) errors.company = 'Company name is required.'
  if (!values.name.trim()) errors.name = 'Contact name is required.'
  if (values.email && !isValidEmail(values.email)) errors.email = 'Enter a valid email address.'
  if (values.phone && !PHONE_PATTERN.test(values.phone.trim())) errors.phone = 'Enter a valid phone number.'
  return errors
}

function AddClientModal({ open, onClose, onSaved }) {
  const { values, errors, saving, submitError, handleChange, submit } = useFormState(EMPTY, validate)

  const handleSubmit = async (event) => {
    event.preventDefault()
    const ok = await submit(
      (v) =>
        createClient({
          company: v.company.trim(),
          name: v.name.trim(),
          email: v.email.trim().toLowerCase(),
          phone: v.phone.trim(),
        }),
      firestoreMessage,
    )
    if (ok) {
      onSaved?.(`${values.company.trim()} was added as a client.`)
      onClose()
    }
  }

  const field = (name, label, props = {}, opts = {}) => (
    <FormField label={label} htmlFor={`client-${name}`} error={errors[name]} {...opts}>
      <TextInput
        id={`client-${name}`}
        name={name}
        value={values[name]}
        onChange={handleChange}
        invalid={Boolean(errors[name])}
        {...props}
      />
    </FormField>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add client"
      subtitle="Clients can then be linked to projects."
      width={560}
      footer={
        <>
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-client-form" icon={Building2} disabled={saving}>
            {saving ? 'Saving…' : 'Add client'}
          </Button>
        </>
      }
    >
      <form id="add-client-form" onSubmit={handleSubmit} noValidate className={styles.form}>
        <div className={styles.grid}>
          {field('company', 'Company', { placeholder: 'e.g. Northwind Retail', autoFocus: true }, { required: true })}
          {field('name', 'Contact person', { placeholder: 'e.g. Jesse James' }, { required: true })}
          {field('email', 'Email', { type: 'email', placeholder: 'contact@company.com' }, { hint: 'Optional' })}
          {field('phone', 'Phone', { type: 'tel', placeholder: '+1 415 555 0100' }, { hint: 'Optional' })}
        </div>
        {submitError && <p className={styles.submitError}>{submitError}</p>}
      </form>
    </Modal>
  )
}

export default AddClientModal
