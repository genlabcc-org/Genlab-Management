import { useEffect, useRef } from 'react'
import { createRobotScene } from './robotScene.js'
import styles from './FloatingBot.module.css'

/**
 * The 3D robot. `mode` is 'idle' | 'runLeft' | 'runRight' | 'wave'; `speed` is
 * how fast the bot moves across the screen when running (px/s).
 * Calls onError if WebGL is unavailable. Loaded lazily (pulls in three.js).
 */
function RobotCanvas({ mode = 'idle', speed, onError }) {
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const modeRef = useRef({ mode, speed })

  useEffect(() => {
    try {
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      sceneRef.current = createRobotScene(canvasRef.current, { reducedMotion })
      sceneRef.current.setMode(modeRef.current.mode, { speed: modeRef.current.speed })
    } catch {
      onError?.()
    }
    return () => {
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [onError])

  useEffect(() => {
    modeRef.current = { mode, speed }
    sceneRef.current?.setMode(mode, { speed })
  }, [mode, speed])

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
}

export default RobotCanvas
