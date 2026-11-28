import { FolderPlus } from 'lucide-react'
import { PROJECT_STATUSES } from '../../../constants/projects.js'
import { createProject } from '../../../services/db/projectsService.js'
import { useClients } from '../../../hooks/useCollections.js'
import { useFormState } from '../../../hooks/useFormState.js'
import { firestoreMessage } from '../../../utils/firestoreError.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from '../../../styles/forms.module.css'

const EMPTY = { name: '', clientId: '', status: 'Planning', dueDate: '' }

function validate(values) {
  const errors = {}
  if (!values.name.trim()) errors.name = 'Project name is required.'
  if (!values.clientId) errors.clientId = 'Choose a client.'
  return errors
}

function AddProjectModal({ open, onClose, onSaved, onAddClient }) {
  const { clients } = useClients()
  const { values, errors, saving, submitError, handleChange, submit } = useFormState(EMPTY, validate)

  const clientOptions = clients.map((c) => ({ value: c.id, label: c.company }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    const client = clients.find((c) => c.id === values.clientId)
    const ok = await submit(
      (v) =>
        createProject({
          name: v.name.trim(),
          clientId: v.clientId,
          // Stored alongside the id so lists don't need a second lookup.
          clientName: client?.company || '',
          status: v.status,
          dueDate: v.dueDate || '',
        }),
      firestoreMessage,
    )
    if (ok) {
      onSaved?.(`Project “${values.name.trim()}” created.`)
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add project"
      subtitle="Track a client project from planning to delivery."
      width={560}
      footer={
        <>
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-project-form" icon={FolderPlus} disabled={saving}>
            {saving ? 'Saving…' : 'Add project'}
          </Button>
        </>
      }
    >
      <form id="add-project-form" onSubmit={handleSubmit} noValidate className={styles.form}>
        <FormField label="Project name" htmlFor="project-name" error={errors.name} required>
          <TextInput
            id="project-name"
            name="name"
            value={values.name}
            onChange={handleChange}
            invalid={Boolean(errors.name)}
            placeholder="e.g. Mobile Banking App"
            autoFocus
          />
        </FormField>

        <FormField label="Client" htmlFor="project-client" error={errors.clientId} required>
          <SelectInput
            id="project-client"
            name="clientId"
            value={values.clientId}
            onChange={handleChange}
            options={clientOptions}
            placeholder={clients.length ? 'Select client' : 'No clients yet'}
            invalid={Boolean(errors.clientId)}
          />
        </FormField>
        {!clients.length && onAddClient && (
          <button type="button" className={styles.hintLink} onClick={onAddClient}>
            Add your first client
          </button>
        )}

        <div className={styles.grid}>
          <FormField label="Status" htmlFor="project-status">
            <SelectInput
              id="project-status"
              name="status"
              value={values.status}
              onChange={handleChange}
              options={PROJECT_STATUSES.map((s) => s.value)}
            />
          </FormField>
          <FormField label="Due date" htmlFor="project-due" hint="Optional">
            <TextInput id="project-due" name="dueDate" type="date" value={values.dueDate} onChange={handleChange} />
          </FormField>
        </div>
        {submitError && <p className={styles.submitError}>{submitError}</p>}
      </form>
    </Modal>
  )
}

export default AddProjectModal
