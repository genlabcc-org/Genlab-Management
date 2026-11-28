import { useNavigate } from 'react-router-dom'
import { QUICK_ACTIONS } from '../../../constants/dashboardData.js'
import styles from './QuickActions.module.css'

function QuickActions({ onAction }) {
  const navigate = useNavigate()

  const handleClick = (action) => {
    if (action.path) navigate(action.path)
    onAction?.(action.id)
  }

  return (
    <ul className={styles.actions}>
      {QUICK_ACTIONS.map((action) => {
        const Icon = action.icon
        return (
          <li key={action.id}>
            <button type="button" className={styles.action} onClick={() => handleClick(action)}>
              <span className={styles.circle}>
                <Icon size={18} strokeWidth={2} />
              </span>
              <span className={styles.label}>{action.label}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default QuickActions
