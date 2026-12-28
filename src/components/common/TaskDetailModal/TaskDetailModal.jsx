import { CalendarDays, Check, CheckCircle2, Clock, FolderKanban } from 'lucide-react'
import { formatDate, formatTime12h, timestampToISODate } from '../../../utils/date.js'
import Avatar from '../Avatar/Avatar.jsx'
import Badge from '../Badge/Badge.jsx'
import Button from '../Button/Button.jsx'
import { SelectInput } from '../FormField/FormField.jsx'
import Modal from '../Modal/Modal.jsx'
import styles from './TaskDetailModal.module.css'

const STATUS_LABEL = {
  todo: 'To do',
  'in-progress': 'In progress',
  'on-hold': 'On hold',
  done: 'Completed',
  dropped: 'Dropped',
}

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do', tone: 'info' },
  { value: 'in-progress', label: 'In progress', tone: 'warning' },
  { value: 'on-hold', label: 'On hold', tone: 'purple' },
  { value: 'done', label: 'Completed', tone: 'success' },
  { value: 'dropped', label: 'Dropped', tone: 'danger' },
]

const statusClassKey = (status) => {
  if (status === 'in-progress') return 'statusProgress'
  if (status === 'on-hold') return 'statusHold'
  if (status === 'done') return 'statusDone'
  if (status === 'dropped') return 'statusDropped'
  return 'statusTodo'
}

const priorityTone = (priority) => {
  if (priority === 'High') return 'danger'
  if (priority === 'Medium') return 'warning'
  return 'neutral'
}

function TaskDetailModal({
  open,
  onClose,
  task,
  projectName = '',
  assignees = [],
  assigneeNames = [],
  currentEmployeeId = '',
  today = '',
  canEdit = false,
  canToggleDone = false,
  canClaim = false,
  canUnassign = false,
  onEdit,
  onDelete,
  onToggleDone,
  onStatusChange,
  onClaim,
  onUnassign,
  busy = false,
}) {
  if (!open || !task) return null

  const status = task.status || (task.done ? 'done' : 'todo')
  const isDone = status === 'done' || Boolean(task.done)
  const isClosed = isDone || status === 'dropped'
  const dueDate = task.dueDate || task.date || ''
  const dueTime = task.dueTime || task.time || ''
  const endTime = task.endTime || ''
  const isOverdue = Boolean(dueDate && today && dueDate < today && !isClosed)
  const priority = task.priority || 'Medium'
  const notes = task.notes || task.description || ''
  const createdDate = timestampToISODate(task.createdAt)
  const completedDate = isDone ? timestampToISODate(task.completedAt || task.updatedAt) : ''
  const assignedBy = task.assignedByName || ''
  const addedBy = task.createdByName || ''

  const assigneeItems =
    assignees.length > 0
      ? assignees.map((emp) => ({
          key: emp.id,
          name: emp.name,
          photoURL: emp.photoURL,
          isMe: Boolean(currentEmployeeId && emp.id === currentEmployeeId),
        }))
      : assigneeNames.map((name, idx) => ({
          key: `${name}-${idx}`,
          name,
          photoURL: '',
          isMe: false,
        }))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Task details"
      width={500}
      mobilePage
      footer={
        <div className={styles.footer}>
          <div className={styles.footerLeft}>
            {canEdit && onEdit && (
              <button
                type="button"
                className={styles.textBtn}
                onClick={() => {
                  onClose?.()
                  onEdit(task)
                }}
              >
                Edit
              </button>
            )}
            {canEdit && onDelete && (
              <button
                type="button"
                className={`${styles.textBtn} ${styles.textBtnDanger}`}
                onClick={() => {
                  onClose?.()
                  onDelete(task)
                }}
              >
                Delete
              </button>
            )}
            {canUnassign && onUnassign && (
              <button
                type="button"
                className={`${styles.textBtn} ${styles.textBtnDanger}`}
                onClick={() => onUnassign(task)}
                disabled={busy}
              >
                {busy ? 'Unassigning…' : 'Unassign'}
              </button>
            )}
          </div>

          <div className={styles.footerRight}>
            {canClaim && onClaim ? (
              <Button size="sm" onClick={() => onClaim(task)} disabled={busy}>
                {busy ? 'Assigning…' : 'Assign to myself'}
              </Button>
            ) : canToggleDone && onToggleDone && status !== 'dropped' ? (
              <Button
                size="sm"
                variant={isDone ? 'soft' : 'ink'}
                icon={isDone ? undefined : Check}
                onClick={() => onToggleDone(task)}
                disabled={busy}
              >
                {isDone ? 'Mark incomplete' : 'Mark completed'}
              </Button>
            ) : (
              <Button variant="soft" size="sm" onClick={onClose} className={styles.closeBtn}>
                Close
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className={styles.body}>
        <div className={styles.headRow}>
          <h3 className={`${styles.taskTitle} ${isClosed ? styles.strike : ''}`}>
            {task.title || 'Untitled task'}
          </h3>
          {canToggleDone && onStatusChange ? (
            <SelectInput
              aria-label="Task status"
              value={status}
              options={STATUS_OPTIONS}
              triggerLabel={STATUS_LABEL[status] || 'To do'}
              onChange={(e) => onStatusChange(task, e.target.value)}
              className={`${styles.statusSelect} ${styles[statusClassKey(status)]}`}
            />
          ) : (
            <span className={`${styles.statusPill} ${styles[statusClassKey(status)]}`}>
              {STATUS_LABEL[status] || 'To do'}
            </span>
          )}
        </div>

        <div className={styles.metaGrid}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Project</span>
            {projectName ? (
              <span className={styles.metaValue}>
                <FolderKanban size={12} className={styles.metaIcon} />
                <span>{projectName}</span>
              </span>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </div>

          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Priority</span>
            <div>
              <Badge tone={priorityTone(priority)}>{priority}</Badge>
            </div>
          </div>

          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Due date</span>
            {dueDate ? (
              <span className={`${styles.metaValue} ${isOverdue ? styles.overdue : ''}`}>
                <CalendarDays size={12} className={styles.metaIcon} />
                <span>{formatDate(dueDate)}</span>
              </span>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </div>

          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Time</span>
            {dueTime ? (
              <span className={styles.metaValue}>
                <Clock size={12} className={styles.metaIcon} />
                <span>
                  {formatTime12h(dueTime)}
                  {endTime ? ` – ${formatTime12h(endTime)}` : ''}
                </span>
              </span>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </div>

          {isDone && completedDate && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Completed on</span>
              <span className={`${styles.metaValue} ${styles.completedValue}`}>
                <CheckCircle2 size={12} className={styles.metaIcon} />
                <span>{formatDate(completedDate)}</span>
              </span>
            </div>
          )}

          <div className={`${styles.metaItem} ${styles.metaFull}`}>
            <span className={styles.metaLabel}>
              {assigneeItems.length > 1 ? 'Assignees' : 'Assignee'}
            </span>
            {assigneeItems.length > 0 ? (
              <div className={styles.assigneeList}>
                {assigneeItems.map((person) => (
                  <span key={person.key} className={styles.assigneeChip}>
                    <Avatar
                      name={person.name}
                      src={person.photoURL}
                      size="sm"
                      viewable={false}
                      className={styles.chipAvatar}
                    />
                    <span>
                      {person.name}
                      {person.isMe ? ' (You)' : ''}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <span className={styles.muted}>Unassigned</span>
            )}
          </div>
        </div>

        {status === 'dropped' && task.dropNote && (
          <div className={styles.dropBox}>
            <span className={styles.dropLabel}>Drop reason</span>
            <p className={styles.dropText}>{task.dropNote}</p>
          </div>
        )}

        {notes ? (
          <div className={styles.notesBlock}>
            <span className={styles.metaLabel}>Notes</span>
            <p className={styles.notesText}>{notes}</p>
          </div>
        ) : null}

        {(assignedBy || addedBy || createdDate) && (
          <div className={styles.metaFooter}>
            {assignedBy && <span>Assigned by {assignedBy}</span>}
            {addedBy && addedBy !== assignedBy && <span>Created by {addedBy}</span>}
            {createdDate && <span>Created {formatDate(createdDate)}</span>}
          </div>
        )}
      </div>
    </Modal>
  )
}

export default TaskDetailModal
