import { Plus } from 'lucide-react'
import IconButton from '../../common/IconButton/IconButton.jsx'
import TaskCard from './TaskCard.jsx'
import styles from './MyTasks.module.css'

function TaskColumn({ title, tone, tasks, onAdd, onToggle, onDelete }) {
  const open = tasks.filter((task) => !task.done).length

  return (
    <div className={styles.column}>
      <header className={styles.columnHeader}>
        <span className={`${styles.dot} ${styles[tone]}`} />
        <span className={styles.columnTitle}>{title}</span>
        <span className={styles.count}>{open}</span>
        <IconButton icon={Plus} label={`Add ${title} task`} size={15} onClick={onAdd} />
      </header>
      {tasks.length ? (
        <ul className={styles.tasks}>
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onToggle={onToggle} onDelete={onDelete} />
          ))}
        </ul>
      ) : (
        <button type="button" className={styles.emptyColumn} onClick={onAdd}>
          <Plus size={14} />
          Add a task
        </button>
      )}
    </div>
  )
}

export default TaskColumn
