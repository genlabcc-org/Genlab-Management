import { useState } from 'react'
import { Columns3, Maximize2, Rows3 } from 'lucide-react'
import { TASK_COLUMNS } from '../../../data/dashboardData.js'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import TaskColumn from './TaskColumn.jsx'
import styles from './MyTasks.module.css'

function MyTasks() {
  const [layout, setLayout] = useState('board')

  return (
    <section>
      <SectionHeader
        title="My Tasks"
        actions={
          <>
            <button type="button" className={styles.expand}>
              Expand <Maximize2 size={14} />
            </button>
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
      <div className={`${styles.board} ${layout === 'list' ? styles.list : ''}`}>
        {TASK_COLUMNS.map((column) => (
          <TaskColumn key={column.id} {...column} />
        ))}
      </div>
    </section>
  )
}

export default MyTasks
