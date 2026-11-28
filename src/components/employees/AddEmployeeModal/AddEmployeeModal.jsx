import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import {
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  WORK_LOCATIONS,
} from '../../../constants/employees.js'
import { toISODate } from '../../../utils/date.js'
import { isValidEmail } from '../../../utils/validators.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from './AddEmployeeModal.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

const emptyForm = () => ({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  department: '',
  role: '',
  type: 'Full-time',
  location: 'Office',
  joinDate: toISODate(),
  status: 'Active',
})

function validate(values, existingEmails) {
  const errors = {}
  if (!values.firstName.trim()) errors.firstName = 'First name is required.'
  if (!values.lastName.trim()) errors.lastName = 'Last name is required.'
  if (!values.email.trim()) errors.email = 'Work email is required.'
  else if (!isValidEmail(values.email)) errors.email = 'Enter a valid email address.'
  else if (existingEmails.has(values.email.trim().toLowerCase()))
    errors.email = 'An employee with this email already exists.'
  if (values.phone && !PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = 'Enter a valid phone number.'
  if (!values.department) errors.department = 'Choose a department.'
  if (!values.role.trim()) errors.role = 'Job title is required.'
  if (!values.joinDate) errors.joinDate = 'Joining date is required.'
  return errors
}

function AddEmployeeModal({ open, onClose, onSubmit, existingEmails }) {
  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const close = () => {
    setValues(emptyForm())
    setErrors({})
    onClose()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validate(values, existingEmails)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    const { firstName, lastName, ...rest } = values
    setSaving(true)
    // onSubmit saves to Firestore; it returns false on failure so the form keeps its values.
    const ok = await onSubmit({
      ...rest,
      name: `${firstName.trim()} ${lastName.trim()}`,
      email: values.email.trim().toLowerCase(),
      phone: values.phone.trim(),
      role: values.role.trim(),
    })
    setSaving(false)
    if (ok === false) return
    setValues(emptyForm())
    setErrors({})
  }

  const field = (name, label, input, { required, hint, wide } = {}) => (
    <FormField
      label={label}
      htmlFor={`emp-${name}`}
      error={errors[name]}
      required={required}
      hint={hint}
      className={wide ? styles.wide : ''}
    >
      {input}
    </FormField>
  )

  const text = (name, props = {}) => (
    <TextInput
      id={`emp-${name}`}
      name={name}
      value={values[name]}
      onChange={handleChange}
      invalid={Boolean(errors[name])}
      {...props}
    />
  )

  const select = (name, options, props = {}) => (
    <SelectInput
      id={`emp-${name}`}
      name={name}
      value={values[name]}
      onChange={handleChange}
      options={options}
      invalid={Boolean(errors[name])}
      {...props}
    />
  )

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add new employee"
      subtitle="An employee ID is generated automatically when you save."
      footer={
        <>
          <Button variant="soft" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="add-employee-form" icon={UserPlus} disabled={saving}>
            {saving ? 'Saving…' : 'Add employee'}
          </Button>
        </>
      }
    >
      <form id="add-employee-form" onSubmit={handleSubmit} noValidate className={styles.form}>
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Personal details</h3>
          <div className={styles.grid}>
            {field('firstName', 'First name', text('firstName', { placeholder: 'e.g. Sarah', autoFocus: true }), { required: true })}
            {field('lastName', 'Last name', text('lastName', { placeholder: 'e.g. Liu' }), { required: true })}
            {field('email', 'Work email', text('email', { type: 'email', placeholder: 'name@genlab.io' }), { required: true })}
            {field('phone', 'Phone', text('phone', { type: 'tel', placeholder: '+1 415 555 0100' }), { hint: 'Optional' })}
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Job details</h3>
          <div className={styles.grid}>
            {field('department', 'Department', select('department', DEPARTMENTS, { placeholder: 'Select department' }), { required: true })}
            {field('role', 'Job title', text('role', { placeholder: 'e.g. Frontend Engineer' }), { required: true })}
            {field('type', 'Employment type', select('type', EMPLOYMENT_TYPES))}
            {field('location', 'Work location', select('location', WORK_LOCATIONS))}
            {field('joinDate', 'Joining date', text('joinDate', { type: 'date' }), { required: true })}
            {field('status', 'Status', select('status', EMPLOYEE_STATUSES.map((s) => s.value)))}
          </div>
        </section>
      </form>
    </Modal>
  )
}

export default AddEmployeeModal
