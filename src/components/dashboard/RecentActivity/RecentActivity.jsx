import { Briefcase, Building2, FolderKanban, MoreVertical, Users } from 'lucide-react'
import { RECENT_CLIENTS, RECENT_PROJECTS, RECENT_TEAM } from '../../../data/dashboardData.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import IconButton from '../../common/IconButton/IconButton.jsx'
import SectionHeader from '../../common/SectionHeader/SectionHeader.jsx'
import ActivityColumn from './ActivityColumn.jsx'
import styles from './RecentActivity.module.css'

function ActivityRow({ avatar, title, subtitle, badge }) {
  return (
    <li className={styles.row}>
      {avatar}
      <div className={styles.rowText}>
        <p className={styles.rowTitle}>{title}</p>
        <p className={styles.rowSub}>{subtitle}</p>
      </div>
      {badge}
      <IconButton icon={MoreVertical} label="More options" variant="ghost" size={15} />
    </li>
  )
}

function RecentActivity() {
  return (
    <section>
      <SectionHeader title="Recent Activity" />
      <div className={styles.grid}>
        <ActivityColumn title="Projects" icon={FolderKanban}>
          {RECENT_PROJECTS.map((p) => (
            <ActivityRow
              key={p.id}
              avatar={<Avatar name={p.name} icon={FolderKanban} tone={p.tone} />}
              title={p.name}
              subtitle={p.client}
              badge={<Badge tone={p.tone}>{p.status}</Badge>}
            />
          ))}
        </ActivityColumn>

        <ActivityColumn title="Team" icon={Users}>
          {RECENT_TEAM.map((m) => (
            <ActivityRow
              key={m.id}
              avatar={<Avatar name={m.name} />}
              title={m.name}
              subtitle={m.role}
              badge={<Badge tone={m.tone}>{m.status}</Badge>}
            />
          ))}
        </ActivityColumn>

        <ActivityColumn title="Clients" icon={Building2}>
          {RECENT_CLIENTS.map((c) => (
            <ActivityRow
              key={c.id}
              avatar={<Avatar name={c.name} />}
              title={c.name}
              subtitle={c.company}
              badge={<Badge icon={Briefcase}>Projects: {c.projects}</Badge>}
            />
          ))}
        </ActivityColumn>
      </div>
    </section>
  )
}

export default RecentActivity
