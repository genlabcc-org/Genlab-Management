import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, X } from 'lucide-react'
import IconButton from '../IconButton/IconButton.jsx'
import styles from './Modal.module.css'

/** With `mobilePage`, the dialog fills the whole screen on phones, like a page of its own. */
function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 640,
  mobilePage = false,
}) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => event.key === 'Escape' && onClose?.()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className={`${styles.overlay} ${mobilePage ? styles.mobilePage : ''}`}
      onMouseDown={onClose}
    >
      <div
        className={styles.panel}
        style={{ maxWidth: width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          {mobilePage && (
            <IconButton icon={ArrowLeft} label="Back" onClick={onClose} className={styles.back} />
          )}
          <div className={styles.heading}>
            <h2 className={styles.title}>{title}</h2>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className={styles.close} />
        </header>
        {children && <div className={styles.body}>{children}</div>}
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export default Modal
