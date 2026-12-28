import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight, ChevronRight, Mail, Trash2, Users } from 'lucide-react'
import { statusTone } from '../../../constants/employees.js'
import { formatDate } from '../../../utils/date.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import EmptyState from '../../common/EmptyState/EmptyState.jsx'
import { SelectInput } from '../../common/FormField/FormField.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import styles from './EmployeeTable.module.css'

function EmployeeTable({
  employees,
  onRemove,
  departmentFilter = 'all',
  onDepartmentChange,
  teamOptions = [],
  statusFilter = 'all',
  onStatusChange,
  statusOptions = [],
  embedded = false,
}) {
  const navigate = useNavigate()

  return (
    <>
      <div className={embedded ? styles.wrapEmbedded : styles.wrap}>
        <table className={styles.table}>
        <thead>
          <tr>
            <th>Employee</th>
            <th>ID</th>
            <th className={onDepartmentChange ? styles.filterTh : undefined}>
              {onDepartmentChange ? (
                <SelectInput
                  value={departmentFilter}
                  onChange={(e) => onDepartmentChange(e.target.value)}
                  options={teamOptions}
                  triggerLabel={departmentFilter === 'all' ? 'Team' : undefined}
                  aria-label="Filter by team"
                  className={`${styles.thFilterSelect} ${departmentFilter !== 'all' ? styles.thFilterActive : ''}`}
                />
              ) : (
                'Team'
              )}
            </th>
            <th>Type</th>
            <th>Location</th>
            <th>Joined</th>
            <th className={onStatusChange ? styles.filterTh : undefined}>
              {onStatusChange ? (
                <SelectInput
                  value={statusFilter}
                  onChange={(e) => onStatusChange(e.target.value)}
                  options={statusOptions}
                  triggerLabel={statusFilter === 'all' ? 'Status' : undefined}
                  aria-label="Filter by status"
                  className={`${styles.thFilterSelect} ${statusFilter !== 'all' ? styles.thFilterActive : ''}`}
                />
              ) : (
                'Status'
              )}
            </th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {employees.length === 0 ? (
            <tr>
              <td colSpan={8} className={styles.emptyCell}>
                <EmptyState
                  icon={Users}
                  title="No employees match your filters"
                  description="Try clearing your search or column filters."
                />
              </td>
            </tr>
          ) : (
            employees.map((emp) => (
              <tr
                key={emp.id}
                className={styles.row}
                onClick={() => navigate(`/employees/${emp.id}`)}
              >
                <td>
                  <Link
                    to={`/employees/${emp.id}`}
                    className={styles.person}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Avatar name={emp.name} src={emp.photoURL} />
                    <div className={styles.personText}>
                      <p className={styles.name}>{emp.name}</p>
                      <p className={styles.sub}>{emp.role}</p>
                    </div>
                  </Link>
                </td>
                <td className={styles.code}>{emp.code}</td>
                <td>{emp.department}</td>
                <td>{emp.type}</td>
                <td>{emp.location}</td>
                <td className={styles.muted}>{formatDate(emp.joinDate)}</td>
                <td>
                  <Badge tone={statusTone(emp.status)}>{emp.status}</Badge>
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <div className={styles.actions}>
                    <Link
                      to={`/employees/${emp.id}`}
                      className={styles.mail}
                      title={`View ${emp.name}`}
                    >
                      <ArrowUpRight size={15} />
                    </Link>
                    <a href={`mailto:${emp.email}`} className={styles.mail} title={emp.email}>
                      <Mail size={15} />
                    </a>
                    <IconButton
                      icon={Trash2}
                      label={`Remove ${emp.name}`}
                      variant="ghost"
                      size={15}
                      className={styles.remove}
                      onClick={() => onRemove(emp)}
                    />
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      </div>

      {/* Phones: just the photo, name and code; tapping a row opens the employee's page. */}
      <div className={styles.mobileList}>
        {employees.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No employees match your filters"
            description="Try clearing your search or column filters."
          />
        ) : (
          employees.map((emp) => (
            <Link key={emp.id} to={`/employees/${emp.id}`} className={styles.mobileRow}>
              <Avatar name={emp.name} src={emp.photoURL} viewable={false} />
              <span className={styles.mobileName}>{emp.name}</span>
              <span className={styles.mobileCode}>{emp.code}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          ))
        )}
      </div>
    </>
  )
}

export default EmployeeTable
