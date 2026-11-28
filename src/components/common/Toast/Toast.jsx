import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import styles from './Toast.module.css'

/** `message` is a string (success) or `{ text, tone: 'error' }` — see utils/toast.js. */
function Toast({ message, onClose, duration = 3200 }) {
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(onClose, duration)
    return () => clearTimeout(timer)
  }, [message, onClose, duration])

  if (!message) return null
  const text = typeof message === 'string' ? message : message.text
  const isError = typeof message === 'object' && message.tone === 'error'
  const Icon = isError ? AlertCircle : CheckCircle2

  return createPortal(
    <div className={`${styles.toast} ${isError ? styles.error : ''}`} role={isError ? 'alert' : 'status'}>
      <Icon size={18} className={styles.icon} />
      <span className={styles.text}>{text}</span>
      <button type="button" className={styles.close} onClick={onClose} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>,
    document.body,
  )
}

export default Toast
