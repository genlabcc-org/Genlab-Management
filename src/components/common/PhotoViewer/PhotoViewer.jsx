import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import styles from './PhotoViewer.module.css'

/** Full-size view of one photo. Closes on Escape, the × button or a click outside the photo. */
function PhotoViewer({ src, name, onClose }) {
  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // React passes portal clicks up to the avatar's parents (links, clickable rows),
  // so every click here is stopped to avoid navigating away when closing.
  const stop = (event) => {
    event.preventDefault()
    event.stopPropagation()
  }
  const close = (event) => {
    stop(event)
    onClose()
  }

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={name ? `Photo of ${name}` : 'Photo'}
      onClick={close}
    >
      <figure className={styles.frame} onClick={stop}>
        <img src={src} alt={name || ''} className={styles.image} referrerPolicy="no-referrer" />
        {name && <figcaption className={styles.caption}>{name}</figcaption>}
      </figure>
      <button type="button" className={styles.close} onClick={close} aria-label="Close photo" autoFocus>
        <X size={20} />
      </button>
    </div>,
    document.body,
  )
}

export default PhotoViewer
