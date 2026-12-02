import { useState } from 'react'
import { getInitials } from '../../../utils/validators.js'
import PhotoViewer from '../PhotoViewer/PhotoViewer.jsx'
import styles from './Avatar.module.css'

const TONES = ['primary', 'success', 'info', 'purple', 'warning', 'danger']

function toneFor(name = '') {
  const sum = [...name].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return TONES[sum % TONES.length]
}

/**
 * Round profile picture with initials as a fallback.
 * When there is a photo, clicking it opens it full size (pass viewable={false} to turn off).
 */
function Avatar({ name, size = 'md', tone, icon: Icon, src, viewable = true }) {
  const [imageFailed, setImageFailed] = useState(false)
  const [viewing, setViewing] = useState(false)
  const resolvedTone = tone || toneFor(name)
  const hasPhoto = Boolean(src) && !imageFailed
  const canView = hasPhoto && viewable

  // Avatars often sit inside links or clickable rows: open the photo instead of navigating.
  const open = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setViewing(true)
  }

  return (
    <>
      <span
        className={`${styles.avatar} ${styles[size]} ${styles[resolvedTone]} ${canView ? styles.viewable : ''}`}
        title={canView ? `View photo of ${name}` : name}
        {...(canView
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-label': `View photo of ${name}`,
              onClick: open,
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') open(event)
              },
            }
          : {})}
      >
        {hasPhoto ? (
          <img
            src={src}
            alt={name}
            className={styles.image}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
          />
        ) : Icon ? (
          <Icon size={16} strokeWidth={2.2} />
        ) : (
          getInitials(name)
        )}
      </span>
      {viewing && <PhotoViewer src={src} name={name} onClose={() => setViewing(false)} />}
    </>
  )
}

export default Avatar
