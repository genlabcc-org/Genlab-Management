import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Flag, FolderKanban, Users, X } from 'lucide-react'
import Button from '../Button/Button.jsx'
import { MultiSelectInput, SelectInput, TextInput } from '../FormField/FormField.jsx'
import styles from './TaskModal.module.css'

const statusDotClass = (status) => {
  if (status === 'in-progress') return styles.dotProgress
  if (status === 'on-hold') return styles.dotHold
  if (status === 'done') return styles.dotDone
  if (status === 'dropped') return styles.dotDropped
  return styles.dotTodo
}

const priorityIconClass = (priority) => {
  if (priority === 'High') return styles.prioHigh
  if (priority === 'Medium') return styles.prioMedium
  return styles.prioLow
}

function TaskModal({
  open,
  onClose,
  onSubmit,
  title = 'New task',
  contextBadge = '',
  submitLabel = 'Create task',
  saving = false,
  form,
  onFieldChange,
  error = '',
  idPrefix = 'task-modal',
  showProject = false,
  projectOptions = [],
  showAssignees = false,
  assigneeOptions = [],
  statusOptions = [],
  priorityOptions = [],
  titlePlaceholder = 'Task title',
  notesPlaceholder = 'Add description…',
}) {
  const titleInputRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape' && !saving) onClose?.()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    const raf = window.requestAnimationFrame(() => {
      titleInputRef.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(raf)
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, saving])

  if (!open) return null

  const formId = `${idPrefix}-form`
  const isEditing = title.toLowerCase().includes('edit')

  const handleNotesKeyDown = (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !saving) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={() => {
        if (!saving) onClose?.()
      }}
    >
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <form id={formId} onSubmit={onSubmit} className={styles.form} noValidate>
          <div className={styles.body}>
            {(contextBadge || isEditing) && (
              <div className={styles.contextRow}>
                {contextBadge && (
                  <span className={styles.contextChip}>
                    <FolderKanban size={11} />
                    <span>{contextBadge}</span>
                  </span>
                )}
                {isEditing && <span className={styles.contextLabel}>Edit task</span>}
              </div>
            )}

            <div className={styles.titleRow}>
              <input
                ref={titleInputRef}
                id={`${idPrefix}-title`}
                name="title"
                type="text"
                className={styles.titleInput}
                placeholder={titlePlaceholder}
                value={form.title || ''}
                onChange={onFieldChange}
                disabled={saving}
                autoComplete="off"
              />
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => !saving && onClose?.()}
                disabled={saving}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            <textarea
              id={`${idPrefix}-notes`}
              name="notes"
              rows={2}
              className={styles.notesInput}
              placeholder={notesPlaceholder}
              value={form.notes || ''}
              onChange={onFieldChange}
              onKeyDown={handleNotesKeyDown}
              disabled={saving}
            />

            {form.status === 'dropped' && (
              <div className={styles.dropBox}>
                <textarea
                  id={`${idPrefix}-drop-note`}
                  name="dropNote"
                  rows={2}
                  className={styles.dropTextarea}
                  placeholder="Reason for dropping this task (required)…"
                  value={form.dropNote || ''}
                  onChange={onFieldChange}
                  disabled={saving}
                />
              </div>
            )}

            <div className={styles.pillBar}>
              <SelectInput
                id={`${idPrefix}-status`}
                name="status"
                aria-label="Status"
                value={form.status || 'todo'}
                onChange={onFieldChange}
                options={statusOptions}
                disabled={saving}
                prefix={<span className={`${styles.statusDot} ${statusDotClass(form.status)}`} />}
                className={`${styles.pill} ${styles.pillActive}`}
              />

              <SelectInput
                id={`${idPrefix}-priority`}
                name="priority"
                aria-label="Priority"
                value={form.priority || 'Medium'}
                onChange={onFieldChange}
                options={priorityOptions}
                disabled={saving}
                prefix={<Flag size={11} className={priorityIconClass(form.priority)} />}
                className={`${styles.pill} ${styles.pillActive}`}
              />

              {showAssignees && (
                <MultiSelectInput
                  id={`${idPrefix}-assignees`}
                  name="assigneeIds"
                  aria-label="Assignees"
                  value={form.assigneeIds || []}
                  onChange={onFieldChange}
                  options={assigneeOptions}
                  placeholder="Assignee"
                  searchPlaceholder="Search employee…"
                  compact
                  prefix={<Users size={12} className={styles.pillIcon} />}
                  disabled={saving}
                  className={`${styles.pill} ${(form.assigneeIds || []).length > 0 ? styles.pillActive : ''}`}
                />
              )}

              {showProject && (
                <SelectInput
                  id={`${idPrefix}-project`}
                  name="projectId"
                  aria-label="Project"
                  value={form.projectId || ''}
                  onChange={onFieldChange}
                  options={projectOptions}
                  placeholder="Project"
                  searchable={projectOptions.length > 6}
                  searchPlaceholder="Search project…"
                  prefix={<FolderKanban size={12} className={styles.pillIcon} />}
                  disabled={saving}
                  className={`${styles.pill} ${form.projectId ? styles.pillActive : ''}`}
                />
              )}

              <TextInput
                id={`${idPrefix}-due`}
                name="dueDate"
                aria-label="Due date"
                type="date"
                placeholder="Due date"
                value={form.dueDate || ''}
                onChange={onFieldChange}
                disabled={saving}
                className={`${styles.pill} ${form.dueDate ? styles.pillActive : ''}`}
              />

              <TextInput
                id={`${idPrefix}-time`}
                name="dueTime"
                aria-label="Time"
                type="time"
                placeholder="Time"
                value={form.dueTime || ''}
                onChange={onFieldChange}
                disabled={saving}
                className={`${styles.pill} ${form.dueTime ? styles.pillActive : ''}`}
              />
            </div>
          </div>

          <footer className={styles.footer}>
            <div className={styles.footerLeft}>
              {error && <p className={styles.error}>{error}</p>}
            </div>

            <div className={styles.footerActions}>
              <Button
                type="button"
                variant="soft"
                size="sm"
                onClick={() => !saving && onClose?.()}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? 'Saving…' : submitLabel}
              </Button>
            </div>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  )
}

export default TaskModal

