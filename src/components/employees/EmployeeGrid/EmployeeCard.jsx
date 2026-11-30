import { Link } from 'react-router-dom'
import { ArrowUpRight, Building, CalendarDays, Mail, MapPin, Phone, Trash2 } from 'lucide-react'
import { statusTone } from '../../../constants/employees.js'
import { formatDate } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './EmployeeGrid.module.css'

function EmployeeCard({ employee, onRemove }) {
  const details = [
    { icon: Building, text: `${employee.department} · ${employee.type}` },
    { icon: Mail, text: employee.email },
    { icon: Phone, text: employee.phone || '—' },
    { icon: MapPin, text: employee.location },
    { icon: CalendarDays, text: `Joined ${formatDate(employee.joinDate)}` },
  ]

  return (
    <article className={styles.card}>
      <header className={styles.head}>
        <Link to={`/employees/${employee.id}`} className={styles.headLink}>
          <Avatar name={employee.name} size="lg" src={employee.photoURL} />
          <div className={styles.headText}>
            <p className={styles.name}>{employee.name}</p>
            <p className={styles.role}>{employee.role}</p>
          </div>
        </Link>
        <IconButton
          icon={Trash2}
          label={`Remove ${employee.name}`}
          variant="ghost"
          size={15}
          className={styles.remove}
          onClick={() => onRemove(employee)}
        />
      </header>

      <div className={styles.meta}>
        <span className={styles.code}>{employee.code}</span>
        <Badge tone={statusTone(employee.status)}>{employee.status}</Badge>
      </div>

      <ul className={styles.details}>
        {details.map(({ icon: Icon, text }) => (
          <li key={text} className={styles.detail}>
            <Icon size={14} />
            <span>{text}</span>
          </li>
        ))}
      </ul>

      <Link to={`/employees/${employee.id}`} className={styles.viewBtn}>
        <span>View profile</span>
        <ArrowUpRight size={14} />
      </Link>
    </article>
  )
}

export default EmployeeCard
