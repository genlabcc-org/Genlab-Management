import { Plus } from 'lucide-react'
import IconButton from '../../common/IconButton/IconButton.jsx'
import TaskCard from './TaskCard.jsx'
import styles from './MyTasks.module.css'

function TaskColumn({ title, tone, tasks }) {
  return (
    <div className={styles.column}>
      <header className={styles.columnHeader}>
        <span className={`${styles.dot} ${styles[tone]}`} />
        <span className={styles.columnTitle}>{title}</span>
        <span className={styles.count}>{tasks.length}</span>
        <IconButton icon={Plus} label={`Add ${title} task`} size={15} />
      </header>
      <ul className={styles.tasks}>
        {tasks.map((task) => (
          <TaskCard key={task.id} {...task} />
        ))}
      </ul>
    </div>
  )
}

export default TaskColumn
