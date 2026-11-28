import { ListTodo } from 'lucide-react'
import { TASK_CATEGORIES } from '../../../constants/tasks.js'
import { createTask } from '../../../services/db/tasksService.js'
import { useFormState } from '../../../hooks/useFormState.js'
import { firestoreMessage } from '../../../utils/firestoreError.js'
import { toISODate } from '../../../utils/date.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from '../../../styles/forms.module.css'

const CATEGORY_OPTIONS = TASK_CATEGORIES.map((c) => ({ value: c.id, label: c.title }))
const initialValues = (category = 'general') => ({
  title: '',
  note: '',
  category,
  dueDate: toISODate(),
})

function validate(values) {
  const errors = {}
  if (!values.title.trim()) errors.title = 'Give the task a title.'
  else if (values.title.trim().length > 140) errors.title = 'Keep the title under 140 characters.'
  if (values.note.length > 500) errors.note = 'Keep the note under 500 characters.'
  return errors
}

function AddTaskModal({ open, onClose, onSaved, defaultCategory }) {
  // Mounted only while open, so each time it opens with fresh values.
  const { values, errors, saving, submitError, handleChange, submit } = useFormState(
    initialValues(defaultCategory),
    validate,
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    const ok = await submit(
      (v) =>
        createTask({
          title: v.title.trim(),
          note: v.note.trim(),
          category: v.category,
          dueDate: v.dueDate || '',
        }),
      firestoreMessage,
    )
    if (ok) {
      onSaved?.(`Task “${values.title.trim()}” added.`)
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create task"
      subtitle="Tasks are private to you and appear under My Tasks."
      width={520}
      footer={
        <>
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-task-form" icon={ListTodo} disabled={saving}>
            {saving ? 'Saving…' : 'Create task'}
          </Button>
        </>
      }
    >
      <form id="add-task-form" onSubmit={handleSubmit} noValidate className={styles.form}>
        <FormField label="Title" htmlFor="task-title" error={errors.title} required>
          <TextInput
            id="task-title"
            name="title"
            value={values.title}
            onChange={handleChange}
            invalid={Boolean(errors.title)}
            placeholder="e.g. Review pull request for login flow"
            autoFocus
          />
        </FormField>
        <FormField label="Note" htmlFor="task-note" error={errors.note} hint="Optional">
          <TextInput
            id="task-note"
            name="note"
            value={values.note}
            onChange={handleChange}
            invalid={Boolean(errors.note)}
            placeholder="Any detail that helps"
          />
        </FormField>
        <div className={styles.grid}>
          <FormField label="Category" htmlFor="task-category">
            <SelectInput
              id="task-category"
              name="category"
              value={values.category}
              onChange={handleChange}
              options={CATEGORY_OPTIONS}
            />
          </FormField>
          <FormField label="Due date" htmlFor="task-due" hint="Optional">
            <TextInput id="task-due" name="dueDate" type="date" value={values.dueDate} onChange={handleChange} />
          </FormField>
        </div>
        {submitError && <p className={styles.submitError}>{submitError}</p>}
      </form>
    </Modal>
  )
}

export default AddTaskModal
