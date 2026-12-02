import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Button from '../Button/Button.jsx'
import Modal from '../Modal/Modal.jsx'
import styles from './ConfirmDialog.module.css'

/**
 * Common confirmation popup used across the app for destructive or important actions
 * (deleting employees, logging out, resolving biometric conflicts, etc.).
 */
function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  icon,
  loading = false,
}) {
  const [submitting, setSubmitting] = useState(false)
  const busy = loading || submitting
  const Icon = icon ?? (variant === 'danger' ? AlertTriangle : null)

  const handleConfirm = async () => {
    if (busy || !onConfirm) return
    setSubmitting(true)
    try {
      await onConfirm()
      onClose?.()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={title}
      width={420}
      footer={
        <>
          <Button variant="soft" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            icon={Icon || undefined}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? 'Please wait…' : confirmLabel}
          </Button>
        </>
      }
    >
      {message && <p className={styles.message}>{message}</p>}
    </Modal>
  )
}

export default ConfirmDialog
