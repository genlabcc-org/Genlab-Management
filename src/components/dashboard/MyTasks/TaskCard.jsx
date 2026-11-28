import { useState } from 'react'
import { Check, Clock, MoreVertical } from 'lucide-react'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './MyTasks.module.css'

function TaskCard({ title, note, due }) {
  const [done, setDone] = useState(false)

  return (
    <li className={`${styles.task} ${done ? styles.done : ''}`}>
      <div className={styles.taskTop}>
        <button
          type="button"
          className={styles.check}
          onClick={() => setDone((prev) => !prev)}
          aria-label={done ? 'Mark as not done' : 'Mark as done'}
        >
          {done && <Check size={12} strokeWidth={3} />}
        </button>
        <p className={styles.taskTitle}>{title}</p>
        <IconButton icon={MoreVertical} label="Task options" variant="ghost" size={15} />
      </div>
      <p className={styles.taskNote}>{note}</p>
      <span className={styles.due}>
        <Clock size={12} />
        {due}
      </span>
    </li>
  )
}

export default TaskCard
