import { useEffect, useRef, useState } from 'react'
import { MoreVertical } from 'lucide-react'
import IconButton from '../IconButton/IconButton.jsx'
import styles from './OverflowMenu.module.css'

/**
 * Three-dot menu for page actions, shown on phones only. Put it in the top bar next to the normal
 * buttons and hide those on phones. items: [{ label, icon, onClick, disabled }]
 */
function OverflowMenu({ items, label = 'More actions' }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={wrapRef} className={styles.wrap} data-mobile-icon="">
      <IconButton
        icon={MoreVertical}
        label={label}
        size={18}
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      />
      {open && (
        <div className={styles.menu} role="menu">
          {items.map(({ label: text, icon: Icon, onClick, disabled }) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              className={styles.item}
              disabled={disabled}
              onClick={() => {
                setOpen(false)
                onClick()
              }}
            >
              <Icon size={16} />
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default OverflowMenu
