import { useMemo, useState } from 'react'
import { Columns3, Plus, Rows3 } from 'lucide-react'
import { TASK_CATEGORIES } from '../../../constants/tasks.js'
import Button from '../../common/Button/Button.jsx'
import DataStatus from '../../common/DataStatus/DataStatus.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import TaskColumn from './TaskColumn.jsx'
import styles from './MyTasks.module.css'

/** The signed-in user's tasks from Firestore, grouped by category. */
function MyTasks({ tasks, loading, error, onAdd, onToggle, onDelete }) {
  const [layout, setLayout] = useState('board')

  const columns = useMemo(
    () =>
      TASK_CATEGORIES.map((category) => ({
        ...category,
        tasks: tasks.filter((task) => (task.category || 'general') === category.id),
      })),
    [tasks],
  )

  return (
    <section>
      <SectionHeader
        title="My Tasks"
        actions={
          <>
            <Button variant="surface" size="sm" icon={Plus} onClick={() => onAdd()}>
              New task
            </Button>
            <IconButton
              icon={Columns3}
              label="Board view"
              variant={layout === 'board' ? 'primary' : 'surface'}
              onClick={() => setLayout('board')}
            />
            <IconButton
              icon={Rows3}
              label="List view"
              variant={layout === 'list' ? 'primary' : 'surface'}
              onClick={() => setLayout('list')}
            />
          </>
        }
      />
      {loading || error ? (
        <DataStatus loading={loading} error={error} rows={3} label="Loading tasks" />
      ) : (
        <div className={`${styles.board} ${layout === 'list' ? styles.list : ''}`}>
          {columns.map((column) => (
            <TaskColumn
              key={column.id}
              {...column}
              onAdd={() => onAdd(column.id)}
              onToggle={onToggle}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default MyTasks
