import { FolderKanban, Users, Timer } from 'lucide-react'
import Logo from '../../common/Logo/Logo.jsx'
import styles from './AuthBrandPanel.module.css'

const HIGHLIGHTS = [
  { icon: FolderKanban, label: 'Projects & sprints in one place' },
  { icon: Users, label: 'Teams, clients and contacts' },
  { icon: Timer, label: 'Tasks, timelines and reports' },
]

function AuthBrandPanel() {
  return (
    <aside className={styles.panel}>
      <Logo />

      <div className={styles.content}>
        <h1 className={styles.title}>
          Run your software company from one calm workspace.
        </h1>
        <p className={styles.subtitle}>
          Plan projects, track delivery and keep every client in sync — all inside GenLab
          Management.
        </p>

        <ul className={styles.list}>
          {HIGHLIGHTS.map(({ icon: Icon, label }) => (
            <li key={label} className={styles.item}>
              <span className={styles.itemIcon}>
                <Icon size={16} strokeWidth={2.2} />
              </span>
              {label}
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.footer}>© {new Date().getFullYear()} GenLab. All rights reserved.</p>
    </aside>
  )
}

export default AuthBrandPanel
