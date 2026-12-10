import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import styles from './FloatingBot.module.css'

const RobotCanvas = lazy(() => import('./RobotCanvas.jsx'))

const EDGE = 24 // px kept clear of the left edge of the screen
const BUBBLE_OVERHANG = 124 // 220px bubble − 96px bot: how far the bubble sticks out to the left
const RUN_SPEED = 0.2 // px per ms (constant, so the legs can match it)
const WAVE_MS = 2400

// Trip: home → runLeft → wave → runRight → home
const NEXT = { runLeft: 'wave', wave: 'runRight', runRight: 'home' }

/**
 * Keeps a failure in the 3D robot (e.g. its lazy chunk failing to load) from
 * unmounting the whole app: the bot just disappears instead.
 */
class BotBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.warn('GenBot failed to load:', error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * 3D robot in the bottom-right corner. Click it and it runs to the left side
 * of the screen with a "Stay tuned" bubble, waves, and runs back.
 */
function Bot({ raised }) {
  const [failed, setFailed] = useState(false)
  const [trip, setTrip] = useState({ phase: 'home', distance: 0, ms: 0 })
  const buttonRef = useRef(null)
  const handleError = useCallback(() => setFailed(true), [])

  useEffect(() => {
    const next = NEXT[trip.phase]
    if (!next) return undefined
    const wait = trip.phase === 'wave' ? WAVE_MS : trip.ms
    const id = setTimeout(() => setTrip((prev) => ({ ...prev, phase: next })), wait)
    return () => clearTimeout(id)
  }, [trip.phase, trip.ms])

  // No WebGL: leave the corner empty rather than show a broken widget.
  if (failed) return null

  const startTrip = () => {
    if (trip.phase !== 'home') return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const left = buttonRef.current?.getBoundingClientRect().left ?? 0
    const distance = reduceMotion ? 0 : Math.max(0, left - EDGE - BUBBLE_OVERHANG)
    if (distance === 0) {
      setTrip({ phase: 'wave', distance: 0, ms: 0 })
      return
    }
    setTrip({ phase: 'runLeft', distance, ms: Math.round(Math.max(1200, distance / RUN_SPEED)) })
  }

  const away = trip.phase === 'runLeft' || trip.phase === 'wave'
  const travelling = trip.phase !== 'home'

  return (
    <div
      className={`${styles.dock} ${raised ? styles.raised : ''}`}
      style={{
        transform: away ? `translateX(${-trip.distance}px)` : undefined,
        transitionDuration: `${trip.ms}ms`,
      }}
    >
      {travelling && (
        <div className={styles.bubble} role="status">
          <p className={styles.hello}>Stay tuned!</p>
          <p className={styles.text}>GenBot, your GenLab assistant, is coming soon.</p>
        </div>
      )}

      <button
        ref={buttonRef}
        type="button"
        className={styles.bot}
        onClick={startTrip}
        aria-label="GenBot: say hi"
      >
        <Suspense fallback={null}>
          <RobotCanvas
            mode={trip.phase === 'home' ? 'idle' : trip.phase}
            speed={RUN_SPEED * 1000}
            onError={handleError}
          />
        </Suspense>
      </button>
    </div>
  )
}

function FloatingBot({ raised = false }) {
  return (
    <BotBoundary>
      <Bot raised={raised} />
    </BotBoundary>
  )
}

export default FloatingBot
