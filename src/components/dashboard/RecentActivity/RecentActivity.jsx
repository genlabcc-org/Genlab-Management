import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Briefcase, Building2, FolderKanban, Plus, Users } from 'lucide-react'
import { statusTone } from '../../../constants/employees.js'
import { projectTone } from '../../../constants/projects.js'
import { groupCatalogItemsByClient, groupProjectsByClient } from '../../../utils/clientProjects.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import ActivityColumn from './ActivityColumn.jsx'
import styles from './RecentActivity.module.css'

const LIMIT = 4
const newest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0)

function ActivityRow({ avatar, title, subtitle, badge, to }) {
  const inner = (
    <>
      {avatar}
      <div className={styles.rowText}>
        <p className={styles.rowTitle}>{title}</p>
        <p className={styles.rowSub}>{subtitle}</p>
      </div>
      {badge}
    </>
  )
  return (
    <li>
      {to ? (
        <Link to={to} className={styles.row}>
          {inner}
        </Link>
      ) : (
        <div className={styles.row}>{inner}</div>
      )}
    </li>
  )
}

/** projects / employees / clients: { items, loading, error } — all from Firestore. */
function RecentActivity({ projects, employees, clients, catalogItems = [], onAddProject, onAddClient }) {
  const projectCountByClient = useMemo(() => {
    const projectsMap = groupProjectsByClient(projects.items)
    const catalogMap = groupCatalogItemsByClient(clients.items, catalogItems)
    const counts = {}
    clients.items.forEach((c) => {
      counts[c.id] = (projectsMap.get(c.id)?.length || 0) + (catalogMap.get(c.id)?.length || 0)
    })
    return counts
  }, [projects.items, clients.items, catalogItems])

  const recentEmployees = useMemo(
    () => [...employees.items].sort(newest).slice(0, LIMIT),
    [employees.items],
  )

  return (
    <section>
      <SectionHeader title="Recent Activity" />
      <div className={styles.grid}>
        <ActivityColumn
          title="Projects"
          icon={FolderKanban}
          to="/projects"
          loading={projects.loading}
          error={projects.error}
          isEmpty={!projects.items.length}
          emptyText="No projects yet."
          emptyAction={
            <Button size="sm" icon={Plus} onClick={onAddProject}>
              Add project
            </Button>
          }
        >
          {projects.items.slice(0, LIMIT).map((p) => (
            <ActivityRow
              key={p.id}
              avatar={<Avatar name={p.name} icon={FolderKanban} tone={projectTone(p.status)} />}
              title={p.name}
              subtitle={p.clientName || '—'}
              badge={<Badge tone={projectTone(p.status)}>{p.status}</Badge>}
            />
          ))}
        </ActivityColumn>

        <ActivityColumn
          title="Team"
          icon={Users}
          to="/employees"
          loading={employees.loading}
          isEmpty={!employees.items.length}
          emptyText="No employees yet."
          emptyAction={
            <Link to="/employees?new=1" className={styles.emptyLink}>
              Add employee
            </Link>
          }
        >
          {recentEmployees.map((m) => (
            <ActivityRow
              key={m.id}
              to={`/employees/${m.id}`}
              avatar={<Avatar name={m.name} src={m.photoURL} />}
              title={m.name}
              subtitle={m.role}
              badge={<Badge tone={statusTone(m.status)}>{m.status}</Badge>}
            />
          ))}
        </ActivityColumn>

        <ActivityColumn
          title="Clients"
          icon={Building2}
          to="/clients"
          loading={clients.loading}
          error={clients.error}
          isEmpty={!clients.items.length}
          emptyText="No clients yet."
          emptyAction={
            <Button size="sm" icon={Plus} onClick={onAddClient}>
              Add client
            </Button>
          }
        >
          {clients.items.slice(0, LIMIT).map((c) => (
            <ActivityRow
              key={c.id}
              avatar={<Avatar name={c.company} />}
              title={c.company}
              subtitle={c.name}
              badge={<Badge icon={Briefcase}>Projects: {projectCountByClient[c.id] || 0}</Badge>}
            />
          ))}
        </ActivityColumn>
      </div>
    </section>
  )
}

export default RecentActivity
