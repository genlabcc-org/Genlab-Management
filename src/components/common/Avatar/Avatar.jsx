import { useState } from 'react'
import { getInitials } from '../../../utils/validators.js'
import styles from './Avatar.module.css'

const TONES = ['primary', 'success', 'info', 'purple', 'warning', 'danger']

function toneFor(name = '') {
  const sum = [...name].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return TONES[sum % TONES.length]
}

function Avatar({ name, size = 'md', tone, icon: Icon, src }) {
  const [imageFailed, setImageFailed] = useState(false)
  const resolvedTone = tone || toneFor(name)

  return (
    <span className={`${styles.avatar} ${styles[size]} ${styles[resolvedTone]}`} title={name}>
      {src && !imageFailed ? (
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
  )
}

export default Avatar
