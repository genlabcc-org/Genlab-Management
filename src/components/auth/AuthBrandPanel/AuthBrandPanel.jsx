import { CalendarCheck, FolderKanban, Users } from 'lucide-react'
import Logo from '../../common/Logo/Logo.jsx'
import styles from './AuthBrandPanel.module.css'

const HIGHLIGHTS = [
  { icon: Users, label: 'Employee directory & onboarding' },
  { icon: CalendarCheck, label: 'Biometric & daily attendance tracking' },
  { icon: FolderKanban, label: 'Project & client operations' },
]

function AuthBrandPanel() {
  return (
    <aside className={styles.panel}>
      <div className={styles.brandTop}>
        <Logo />
        <p className={styles.mobileTagline}>Workforce &amp; operations management</p>
      </div>

      <div className={styles.content}>
        <h1 className={styles.title}>
          Workforce &amp; operations management, unified.
        </h1>
        <p className={styles.subtitle}>
          Manage employees, real-time attendance, projects, and client operations from a single platform.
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
