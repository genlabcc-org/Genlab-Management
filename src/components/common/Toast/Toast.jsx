import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, X } from 'lucide-react'
import styles from './Toast.module.css'

function Toast({ message, onClose, duration = 3200 }) {
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(onClose, duration)
    return () => clearTimeout(timer)
  }, [message, onClose, duration])

  if (!message) return null

  return createPortal(
    <div className={styles.toast} role="status">
      <CheckCircle2 size={18} className={styles.icon} />
      <span className={styles.text}>{message}</span>
      <button type="button" className={styles.close} onClick={onClose} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>,
    document.body,
  )
}

export default Toast
