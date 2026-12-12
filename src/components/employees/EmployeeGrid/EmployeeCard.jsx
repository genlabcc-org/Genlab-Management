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
    {
      key: 'team',
      icon: Building,
      text: [employee.department, employee.type].filter(Boolean).join(' · ') || '—',
    },
    { key: 'email', icon: Mail, text: employee.email || '—', href: employee.email ? `mailto:${employee.email}` : '' },
    { key: 'phone', icon: Phone, text: employee.phone || '—' },
    { key: 'location', icon: MapPin, text: employee.location || '—' },
    { key: 'joined', icon: CalendarDays, text: employee.joinDate ? `Joined ${formatDate(employee.joinDate)}` : '—' },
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
        {details.map(({ key, icon: Icon, text, href }) => (
          <li key={key} className={styles.detail}>
            <Icon size={14} />
            {href ? (
              <a href={href} className={styles.detailLink}>
                {text}
              </a>
            ) : (
              <span>{text}</span>
            )}
          </li>
        ))}
      </ul>

      <div className={styles.footerActions}>
        <Link to={`/employees/${employee.id}`} className={styles.viewBtn}>
          <span>View profile</span>
          <ArrowUpRight size={14} />
        </Link>
        {employee.email && (
          <a
            href={`mailto:${employee.email}`}
            className={styles.mailBtn}
            title={employee.email}
            aria-label={`Email ${employee.name}`}
          >
            <Mail size={15} />
          </a>
        )}
      </div>
    </article>
  )
}

export default EmployeeCard
