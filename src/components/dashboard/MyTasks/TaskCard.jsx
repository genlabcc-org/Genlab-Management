import { Check, Clock, Trash2 } from 'lucide-react'
import { dueLabel } from '../../../utils/date.js'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './MyTasks.module.css'

function TaskCard({ task, onToggle, onDelete }) {
  const { title, note, dueDate, done } = task
  const due = dueLabel(dueDate)

  return (
    <li className={`${styles.task} ${done ? styles.done : ''}`}>
      <div className={styles.taskTop}>
        <button
          type="button"
          className={styles.check}
          onClick={() => onToggle(task)}
          aria-label={done ? 'Mark as not done' : 'Mark as done'}
          aria-pressed={done}
        >
          {done && <Check size={12} strokeWidth={3} />}
        </button>
        <p className={styles.taskTitle}>{title}</p>
        <IconButton
          icon={Trash2}
          label="Delete task"
          variant="ghost"
          size={15}
          className={styles.deleteBtn}
          onClick={() => onDelete(task)}
        />
      </div>
      {note && <p className={styles.taskNote}>{note}</p>}
      {dueDate && (
        <span className={`${styles.due} ${due.overdue && !done ? styles.overdue : ''}`}>
          <Clock size={12} />
          {due.label}
        </span>
      )}
    </li>
  )
}

export default TaskCard
