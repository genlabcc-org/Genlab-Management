import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { formatDate } from '../../../utils/date.js'
import Button from '../Button/Button.jsx'
import styles from './AnnouncementModal.module.css'

const PRIORITY_META = {
  normal: { label: 'Announcement', tone: 'neutral' },
  important: { label: 'Important', tone: 'warning' },
  urgent: { label: 'Urgent', tone: 'danger' },
}

function formatPostedDate(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return formatDate(d.toISOString().slice(0, 10))
}

function AnnouncementModal({
  announcement,
  queueCount = 0,
  onAcknowledge,
  onDismiss,
  onClose,
}) {
  const handleClose = onDismiss || onClose || onAcknowledge
  const closeRef = useRef(handleClose)
  useEffect(() => {
    closeRef.current = handleClose
  }, [handleClose])

  const isOpen = Boolean(announcement)
  useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current?.()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [isOpen])

  if (!announcement) return null

  const meta = PRIORITY_META[announcement.priority] || PRIORITY_META.normal
  const postedDate = formatPostedDate(announcement.createdAt)
  const authorName = announcement.createdByName || 'Admin'
  const audienceTag =
    announcement.audience && announcement.audience !== 'all' && announcement.audienceLabel
      ? announcement.audienceLabel
      : ''
  const metaParts = [authorName, postedDate, audienceTag].filter(Boolean)

  const paragraphs = String(announcement.message || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

  return createPortal(
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={styles.header}>
          <div className={styles.topRow}>
            <span className={`${styles.eyebrow} ${styles[`eyebrow_${meta.tone}`]}`}>
              {meta.tone !== 'neutral' && <span className={styles.dot} aria-hidden="true" />}
              <span>{meta.label}</span>
            </span>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label="Close announcement"
            >
              <X size={16} />
            </button>
          </div>

          <h2 id="announcement-modal-title" className={styles.title}>
            {announcement.title || 'Announcement'}
          </h2>

          {metaParts.length > 0 && (
            <p className={styles.meta}>{metaParts.join(' · ')}</p>
          )}
        </div>

        <div className={styles.body}>
          {paragraphs.length > 0 ? (
            paragraphs.map((para, idx) => (
              <p key={idx} className={styles.paragraph}>
                {para}
              </p>
            ))
          ) : (
            <p className={styles.paragraph}>{announcement.message}</p>
          )}
        </div>

        <footer className={styles.footer}>
          {queueCount > 1 && <span className={styles.queueText}>1 of {queueCount}</span>}
          <div className={styles.actions}>
            {onDismiss && (
              <button type="button" className={styles.laterBtn} onClick={onDismiss}>
                Later
              </button>
            )}
            <Button size="sm" onClick={onAcknowledge || onClose}>
              {onAcknowledge ? (queueCount > 1 ? 'Next' : 'Got it') : 'Close'}
            </Button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

export default AnnouncementModal
