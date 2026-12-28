import { ChevronRight, UserRound } from 'lucide-react'
import { formatDate } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import phone from '../../../styles/phoneList.module.css'
import styles from './TaskPhoneList.module.css'

const STATUS_META = {
  todo: { label: 'To do', tone: 'info' },
  'in-progress': { label: 'In progress', tone: 'warning' },
  'on-hold': { label: 'On hold', tone: 'purple' },
  done: { label: 'Completed', tone: 'success' },
  dropped: { label: 'Dropped', tone: 'danger' },
}

/**
 * Phones: tasks as a simple list in place of the table; tapping one opens its details.
 * items: [{ id, title, project, assignees: [{ name, photoURL }], status, dueDate }]
 */
function TaskPhoneList({ items, today, onOpen }) {
  return (
    <div className={phone.list}>
      {items.map((item) => {
        const status = STATUS_META[item.status] || STATUS_META.todo
        const closed = item.status === 'done' || item.status === 'dropped'
        const overdue = Boolean(item.dueDate && item.dueDate < today && !closed)
        const [first, ...others] = item.assignees
        const person = first ? `${first.name}${others.length ? ` +${others.length}` : ''}` : ''
        return (
          <button
            key={item.id}
            type="button"
            className={phone.row}
            onClick={() => onOpen(item.id)}
          >
            {first ? (
              <Avatar name={first.name} src={first.photoURL} viewable={false} />
            ) : (
              <Avatar name="Unassigned" icon={UserRound} tone="info" viewable={false} />
            )}
            <span className={phone.main}>
              <span className={`${phone.name} ${styles.title} ${closed ? styles.closed : ''}`}>
                {item.title}
              </span>
              <span className={`${phone.sub} ${styles.oneLine}`}>
                {[person || 'Unassigned', item.project].filter(Boolean).join(' · ')}
              </span>
              {item.dueDate && (
                <span className={`${phone.sub} ${overdue ? styles.overdue : ''}`}>
                  {overdue ? 'Overdue' : 'Due'} {formatDate(item.dueDate)}
                </span>
              )}
            </span>
            <Badge tone={status.tone}>{status.label}</Badge>
            <ChevronRight size={16} aria-hidden="true" className={phone.chevron} />
          </button>
        )
      })}
    </div>
  )
}

export default TaskPhoneList
