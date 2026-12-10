/**
 * GenBot — a procedurally built 3D robot rendered with three.js.
 * Glossy black clear-coat body, glass visor fading to a silver chin,
 * lime LED dot-matrix eyes, studio lighting with real reflections.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Leg proportions (hip → knee → ankle → sole), in scene units.
const KNEE_Y = 0.7
const SHIN = 0.66
const ANKLE_TO_SOLE = 0.1
const LEG_LENGTH = KNEE_Y + SHIN + ANKLE_TO_SOLE

// Running gait: each foot is planted for DUTY of the cycle and slides back
// STEP units (matching the ground speed, so it never skates), then swings
// forward lifted by SWING_LIFT with the knee bent.
const RUN_HIP = 1.35 // hip height above the ground while running
const STEP = 1.05
const DUTY = 0.3 // < 0.5: both feet are briefly off the ground between steps
const SWING_LIFT = 0.34
const BOUNCE = 0.04
const VIEW_HEIGHT = 2 * 9.8 * Math.tan(THREE.MathUtils.degToRad(29 / 2)) // visible units, top to bottom

const LIME = 0xd7ff00

function carbonTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const cell = size / 8
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? '#1b1b1b' : '#0c0c0c'
      ctx.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(10, 6)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function shadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(20,20,20,0.55)')
  gradient.addColorStop(1, 'rgba(20,20,20,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function buildMaterials() {
  return {
    gloss: new THREE.MeshPhysicalMaterial({
      color: 0x0b0b0b,
      metalness: 0.35,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    }),
    joint: new THREE.MeshPhysicalMaterial({
      color: 0x070707,
      metalness: 0.65,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
    carbon: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: carbonTexture(),
      metalness: 0.3,
      roughness: 0.38,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    }),
    ring: new THREE.MeshStandardMaterial({ color: 0x2b2b2b, metalness: 0.85, roughness: 0.3 }),
    visor: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.9,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    led: new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false }),
    ledGlow: new THREE.MeshBasicMaterial({
      color: LIME,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  }
}

const capsule = (radius, length) => new THREE.CapsuleGeometry(radius, length, 8, 24)
const sphere = (radius) => new THREE.SphereGeometry(radius, 40, 28)

function mesh(geometry, material, position = [0, 0, 0]) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(...position)
  return m
}

/**
 * Helmet shape: pushes a sphere point towards a rounded square in plan
 * (flatter sides and front) and narrows the lower half into a jaw.
 */
function helmetPoint(v) {
  const r = v.length()
  if (r < 1e-6) return v
  const nx = v.x / r
  const ny = v.y / r
  const nz = v.z / r
  const h = Math.hypot(nx, nz)
  let square = 1
  if (h > 1e-6) {
    const ux = Math.abs(nx / h)
    const uz = Math.abs(nz / h)
    square = THREE.MathUtils.lerp(1, 1 / Math.cbrt(ux ** 3 + uz ** 3), 0.65)
  }
  // Boxier silhouette from the front too: flatter top and straighter sides.
  const box = THREE.MathUtils.lerp(1, 1 / Math.cbrt(h ** 3 + Math.abs(ny) ** 3), 0.55)
  const jaw = 1 - 0.12 * THREE.MathUtils.smoothstep(-ny, 0.1, 1)
  const k = box * r
  return v.set(nx * square * jaw * k, ny * k, nz * square * jaw * k)
}

function helmetGeometry(geo) {
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 1) {
    helmetPoint(v.fromBufferAttribute(pos, i))
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  return geo
}

/** Head-local direction for an angle around the head (az) and down from the top (pol). */
function headDir(az, pol, radius) {
  return new THREE.Vector3(
    Math.sin(az) * Math.sin(pol) * radius,
    Math.cos(pol) * radius,
    Math.cos(az) * Math.sin(pol) * radius,
  )
}

function buildHead(mat) {
  const head = new THREE.Group() // pivots at the neck
  const skull = new THREE.Group()
  skull.position.y = 0.46
  skull.scale.set(0.6, 0.84, 0.66)
  head.add(skull)

  skull.add(mesh(helmetGeometry(new THREE.SphereGeometry(0.5, 64, 48)), mat.gloss))

  // Visor: front-lower part of the head, black glass fading to silver at the chin.
  const visorGeo = new THREE.SphereGeometry(
    0.506,
    64,
    40,
    Math.PI / 2 - 1.0,
    2.0,
    Math.PI * 0.4,
    Math.PI * 0.5,
  )
  const colors = []
  const pos = visorGeo.attributes.position
  const dark = new THREE.Color(0x030303)
  const silver = new THREE.Color(0xc9c9c9)
  for (let i = 0; i < pos.count; i += 1) {
    const t = THREE.MathUtils.smoothstep(-pos.getY(i), 0.02, 0.42)
    const c = dark.clone().lerp(silver, t)
    colors.push(c.r, c.g, c.b)
  }
  visorGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  helmetGeometry(visorGeo)
  skull.add(new THREE.Mesh(visorGeo, mat.visor))

  // LED eyes: 3 × 2 dot matrix each, with a soft additive glow.
  const eyes = new THREE.Group()
  const dotGeo = sphere(0.016)
  const glowGeo = sphere(0.034)
  ;[-0.3, 0.3].forEach((eyeAz) => {
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const p = helmetPoint(headDir(eyeAz + (col - 1) * 0.075, Math.PI * 0.56 + (row - 0.5) * 0.085, 0.512))
        eyes.add(mesh(dotGeo, mat.led, [p.x, p.y, p.z]))
        eyes.add(mesh(glowGeo, mat.ledGlow, [p.x, p.y, p.z]))
      }
    }
  })
  // Blink around the eye line.
  const eyePivot = new THREE.Group()
  const eyeLine = helmetPoint(headDir(0, Math.PI * 0.56, 0.512))
  eyePivot.position.copy(eyeLine)
  eyes.position.sub(eyeLine)
  eyePivot.add(eyes)
  skull.add(eyePivot)

  return { head, eyes: eyePivot }
}

function buildHand(mat, side) {
  const hand = new THREE.Group()
  hand.add(mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.05, 24), mat.ring, [0, 0.01, 0]))
  const palm = mesh(new RoundedBoxGeometry(0.17, 0.19, 0.08, 4, 0.03), mat.gloss, [0, -0.1, 0])
  hand.add(palm)
  const fingerGeo = capsule(0.021, 0.07)
  const tipGeo = capsule(0.02, 0.05)
  const fingers = []
  ;[-0.06, -0.02, 0.02, 0.06].forEach((x, i) => {
    const finger = new THREE.Group()
    finger.position.set(x, -0.2, 0.005)
    finger.rotation.x = 0.18
    const base = mesh(fingerGeo, mat.joint, [0, -0.05, 0])
    const tip = new THREE.Group()
    tip.position.y = -0.1
    tip.rotation.x = 0.35
    tip.add(mesh(tipGeo, mat.joint, [0, -0.035, 0]))
    finger.add(base, tip)
    finger.scale.y = i === 0 || i === 3 ? 0.88 : 1
    hand.add(finger)
    fingers.push({ finger, tip })
  })
  const thumb = new THREE.Group()
  // Fingers curl towards -z (the palm). Once the hand is turned to face the
  // body, local -side·x points forward, so the thumb sits at the front.
  thumb.position.set(-0.085 * side, -0.07, -0.02)
  thumb.rotation.z = -0.6 * side
  thumb.rotation.x = 0.35
  thumb.add(mesh(capsule(0.022, 0.08), mat.joint, [0, -0.06, 0]))
  hand.add(thumb)
  hand.userData = { fingers, thumb }
  return hand
}

/** Curl a hand: -1 flat open palm, 0 relaxed, 1 loose fist. */
function setGrip(hand, curl) {
  const open = Math.max(0, -curl)
  const fist = Math.max(0, curl)
  hand.userData.fingers.forEach(({ finger, tip }) => {
    finger.rotation.x = 0.18 - 0.16 * open + 1.25 * fist
    tip.rotation.x = 0.35 - 0.3 * open + 1.35 * fist
  })
  hand.userData.thumb.rotation.x = 0.35 - 0.2 * open + 0.55 * fist
}

/** Smooth armour shell for a limb: rounded ends, tapering from rTop to rBottom. */
function shell(rTop, rBottom, length) {
  const h = length / 2
  const pts = [
    [0, h + rTop * 0.35],
    [rTop * 0.55, h + rTop * 0.28],
    [rTop * 0.9, h + rTop * 0.08],
    [rTop, h - rTop * 0.25],
    [rBottom, -h + rBottom * 0.25],
    [rBottom * 0.9, -h - rBottom * 0.08],
    [rBottom * 0.55, -h - rBottom * 0.28],
    [0, -h - rBottom * 0.35],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const geo = new THREE.LatheGeometry(pts, 48)
  geo.computeVertexNormals()
  return geo
}

/**
 * Torso shell: a sphere reshaped into a V — broad rounded chest and shoulders
 * tapering to a narrow waist, slightly flatter at the front.
 */
function torsoGeometry() {
  const geo = new THREE.SphereGeometry(1, 72, 64)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  const ss = THREE.MathUtils.smoothstep
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i)
    const t = v.y
    const r = Math.hypot(v.x, v.z)
    // Width/depth profile: narrow waist, full chest held all the way up to the shoulders.
    const width = 0.29 + 0.33 * ss(t, -0.95, 0.25)
    const depth = 0.22 + 0.13 * ss(t, -0.9, 0.2)
    // Round off only the very top (shoulder line) and bottom (waist).
    const top = Math.max(0, t - 0.6) / 0.4
    const bottom = Math.max(0, -t - 0.8) / 0.2
    const cap = Math.sqrt(Math.max(0, 1 - top * top)) * Math.sqrt(Math.max(0, 1 - bottom * bottom))
    const ux = r > 1e-6 ? v.x / r : 0
    const uz = r > 1e-6 ? v.z / r : 0
    pos.setXYZ(i, ux * width * cap, t * 0.82, uz * depth * cap * (uz > 0 ? 0.94 : 1))
  }
  geo.computeVertexNormals()
  return geo
}

function buildArm(mat, side) {
  const arm = new THREE.Group() // pivots at the shoulder
  arm.rotation.z = 0.42 * side // relaxed A-pose, elbows away from the body

  const deltoid = mesh(sphere(1), mat.gloss, [0, -0.02, 0])
  deltoid.scale.set(0.22, 0.24, 0.22)
  arm.add(deltoid)
  arm.add(mesh(shell(0.145, 0.115, 0.38), mat.gloss, [0, -0.3, 0]))
  arm.add(mesh(sphere(0.085), mat.ring, [0, -0.55, 0]))
  arm.add(mesh(new THREE.TorusGeometry(0.09, 0.02, 12, 32), mat.joint, [0, -0.55, 0]).rotateY(Math.PI / 2))

  // Forearm bends back in so the hands hang near the hips.
  const forearm = new THREE.Group()
  forearm.position.y = -0.56
  forearm.rotation.z = -0.3 * side
  forearm.rotation.x = 0.12
  forearm.add(mesh(shell(0.15, 0.095, 0.46), mat.gloss, [0, -0.3, 0]))
  forearm.add(mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.06, 24), mat.ring, [0, -0.57, 0]))
  const hand = buildHand(mat, side)
  hand.position.y = -0.6
  hand.scale.setScalar(1.3)
  // Palm faces the thigh, angled slightly back, thumb forward.
  hand.rotation.y = side * (Math.PI / 2 + 0.15)
  forearm.add(hand)
  arm.add(forearm)
  arm.userData = { forearm, hand, side }
  return arm
}

function buildLeg(mat) {
  const leg = new THREE.Group() // pivots at the hip
  leg.add(mesh(sphere(0.1), mat.ring))
  leg.add(mesh(shell(0.19, 0.13, 0.46), mat.gloss, [0, -0.36, 0]))

  const shin = new THREE.Group() // pivots at the knee
  shin.position.y = -KNEE_Y
  shin.add(mesh(sphere(0.1), mat.ring))
  shin.add(mesh(new THREE.TorusGeometry(0.105, 0.022, 12, 32), mat.joint).rotateY(Math.PI / 2))
  shin.add(mesh(shell(0.145, 0.095, 0.48), mat.gloss, [0, -0.34, 0]))

  const foot = new THREE.Group() // pivots at the ankle
  foot.position.y = -SHIN
  foot.add(mesh(sphere(0.07), mat.ring))
  foot.add(mesh(new RoundedBoxGeometry(0.2, 0.08, 0.36, 4, 0.035), mat.gloss, [0, -ANKLE_TO_SOLE + 0.04, 0.07]))
  shin.add(foot)
  leg.add(shin)
  leg.userData = { shin, foot }
  return leg
}

function buildRobot(mat) {
  const robot = new THREE.Group()

  // Torso: one smooth carbon shell with a lime core light.
  robot.add(mesh(torsoGeometry(), mat.carbon, [0, 0.32, 0]))
  robot.add(mesh(new RoundedBoxGeometry(0.15, 0.026, 0.02, 2, 0.01), mat.led, [0, 0.42, 0.335]))

  // Mechanical pelvis: core block, cross bar and hip actuators.
  robot.add(mesh(new RoundedBoxGeometry(0.36, 0.22, 0.26, 4, 0.07), mat.ring, [0, -0.44, 0]))
  robot.add(mesh(capsule(0.065, 0.46), mat.joint, [0, -0.54, 0]).rotateZ(Math.PI / 2))
  ;[-1, 1].forEach((side) => {
    robot.add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 28), mat.ring, [0.22 * side, -0.5, 0]))
    robot.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 28), mat.gloss, [0.22 * side, -0.39, 0]))
  })

  // Neck with collar rings
  robot.add(mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.22, 32), mat.gloss, [0, 1.16, 0]))
  ;[1.11, 1.2].forEach((y) =>
    robot.add(mesh(new THREE.TorusGeometry(0.13, 0.02, 12, 40), mat.ring, [0, y, 0]).rotateX(Math.PI / 2)),
  )

  const { head, eyes } = buildHead(mat)
  head.position.y = 1.18
  robot.add(head)

  const armL = buildArm(mat, -1)
  armL.position.set(-0.66, 0.84, 0)
  const armR = buildArm(mat, 1)
  armR.position.set(0.66, 0.84, 0)
  const legL = buildLeg(mat)
  legL.position.set(-0.22, -0.62, 0)
  const legR = buildLeg(mat)
  legR.position.set(0.22, -0.62, 0)
  robot.add(armL, armR, legL, legR)

  return { robot, head, eyes, armL, armR, legL, legR }
}

const lerp = THREE.MathUtils.lerp
const GROUND = -2.06 // y of the soles when standing
const HIP_Y = 0.62 // hips sit this far below the robot's origin

/**
 * Two-bone leg IK. Ankle target (z forward, y up) relative to the hip.
 * Returns hip and knee angles in the rig's convention: positive rotation.x
 * swings a limb backwards; the knee always bends backwards.
 */
function solveLeg(z, y) {
  const clamp = THREE.MathUtils.clamp
  const d = Math.min(Math.hypot(z, y), KNEE_Y + SHIN - 1e-4)
  const reach = Math.atan2(z, -y)
  const hipOpen = Math.acos(clamp((KNEE_Y * KNEE_Y + d * d - SHIN * SHIN) / (2 * KNEE_Y * d), -1, 1))
  const inner = Math.acos(clamp((KNEE_Y * KNEE_Y + SHIN * SHIN - d * d) / (2 * KNEE_Y * SHIN), -1, 1))
  return { hip: -(reach + hipOpen), knee: Math.PI - inner }
}

/** Where a foot is at gait phase p (0–1): planted and sliding back, then swinging forward. */
function footPath(p) {
  if (p < DUTY) return { z: STEP / 2 - (STEP * p) / DUTY, lift: 0, swing: 0 }
  const u = (p - DUTY) / (1 - DUTY)
  const arc = Math.sin(Math.PI * u)
  return { z: -STEP / 2 + STEP * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)), lift: SWING_LIFT * arc, swing: arc }
}

/**
 * Mounts the robot on a canvas. Returns { setMode, dispose }.
 * Modes: 'idle' (looks at the pointer), 'runLeft', 'runRight', 'wave'.
 * Throws if WebGL is not available.
 */
export function createRobotScene(canvas, { reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTexture
  scene.environmentIntensity = 0.85

  const key = new THREE.DirectionalLight(0xffffff, 2.4)
  key.position.set(3, 4, 5)
  const rim = new THREE.DirectionalLight(0xffffff, 2.2)
  rim.position.set(-4, 2.5, -3)
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x222222, 0.35))

  const camera = new THREE.PerspectiveCamera(29, 1, 0.1, 50)
  // Framed so the soles sit at the bottom of the canvas (the bot stands on the screen edge).
  camera.position.set(0, 0.3, 9.8)
  camera.lookAt(0, 0.3, 0)

  const mat = buildMaterials()
  const parts = buildRobot(mat)
  scene.add(parts.robot)

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  )
  shadow.position.set(0, GROUND - 0.02, -0.4)
  scene.add(shadow)

  const resize = () => {
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)

  // Pointer: the robot turns and looks towards it.
  const pointer = { x: 0, y: 0 }
  const onMove = (event) => {
    const rect = canvas.getBoundingClientRect()
    const dx = event.clientX - (rect.left + rect.width / 2)
    const dy = event.clientY - (rect.top + rect.height * 0.25)
    pointer.x = THREE.MathUtils.clamp(dx / 700, -1, 1)
    pointer.y = THREE.MathUtils.clamp(dy / 700, -1, 1)
  }
  window.addEventListener('pointermove', onMove)

  const clock = new THREE.Clock()
  let nextBlink = 2.5
  let last = 0
  let mode = 'idle'
  let run = 0 // 0 = standing, 1 = full running pose
  let wave = 0 // 0 = arm down, 1 = waving
  let gait = 0 // running cycle phase, 0–1 (left foot lands at 0)
  let speedPx = 220 // ground speed of the run on screen, px per second
  // Yaw: facing the camera is 0; -π/2 faces screen-left, +π/2 screen-right.
  const FACING = { runLeft: -Math.PI / 2, runRight: Math.PI / 2, wave: 0 }
  parts.robot.rotation.order = 'YXZ' // lean forward in the direction it faces

  const frame = () => {
    const t = clock.getElapsedTime()
    const dt = Math.min(0.05, t - last)
    last = t
    const { robot, head, eyes, armL, armR, legL, legR } = parts
    const foreL = armL.userData.forearm
    const foreR = armR.userData.forearm
    const running = mode === 'runLeft' || mode === 'runRight'
    const blend = Math.min(1, dt * 6)
    run += ((running ? 1 : 0) - run) * blend
    wave += ((mode === 'wave' ? 1 : 0) - wave) * blend
    // Advance the gait so planted feet move back exactly as fast as the bot
    // moves across the screen: no skating.
    const unitsPerPx = VIEW_HEIGHT / (canvas.clientHeight || 1)
    gait = (gait + dt * run * ((speedPx * unitsPerPx * DUTY) / STEP)) % 1
    const pL = gait
    const pR = (gait + 0.5) % 1
    const lean = 0.14 * run
    // Hips are lowest mid-stance and highest in the flight between steps.
    const hipHeight = RUN_HIP - BOUNCE * Math.cos(2 * Math.PI * (2 * pL - DUTY))
    robot.position.y = run * (hipHeight - LEG_LENGTH - HIP_Y * (1 - Math.cos(lean)))
    robot.rotation.x = lean

    const air = Math.max(0, robot.position.y + run * (LEG_LENGTH - RUN_HIP))
    shadow.scale.set(lerp(1.5, 1.8, run) - air * 2, 0.22 - air * 0.4, 1)
    shadow.material.opacity = 0.9 - air * 3

    const ease = 0.06
    const yaw =
      mode in FACING
        ? FACING[mode]
        : pointer.x * 0.35 + (reducedMotion ? 0 : Math.sin(t * 0.4) * 0.12)
    robot.rotation.y += (yaw - robot.rotation.y) * (mode in FACING ? 0.14 : ease)
    const looking = mode === 'idle'
    head.rotation.y += ((looking ? pointer.x * 0.45 : 0) - head.rotation.y) * ease
    head.rotation.x += ((looking ? pointer.y * 0.3 : 0.08 * run) - head.rotation.x) * ease
    head.rotation.z = reducedMotion ? 0 : Math.sin(t * 0.6) * 0.05 * (1 - run)

    // Arms: idle sway → running pump (elbows bent, opposite to the legs) /
    // right-hand wave. Hands: relaxed → loose fists when running → open palm
    // facing the viewer when waving.
    const sway = reducedMotion ? 0 : Math.sin(t * 1.75) * 0.07
    const pump = (p) => 0.6 * Math.cos(2 * Math.PI * (p + 0.06))
    armL.rotation.x = lerp(sway, pump(pL), run)
    armR.rotation.x = lerp(lerp(-sway, pump(pR), run), 0, wave)
    armL.rotation.z = lerp(-0.42, -0.2, run)
    armR.rotation.z = lerp(lerp(0.42, 0.2, run), 2.2, wave)
    foreL.rotation.x = lerp(0.12, -1.4, run)
    foreR.rotation.x = lerp(lerp(0.12, -1.4, run), 0, wave)
    // Forearm bends up so the hand waves above the shoulder.
    foreR.rotation.z = lerp(-0.3, 0.75 + Math.sin(t * 9) * 0.35, wave)
    const handL = armL.userData.hand
    const handR = armR.userData.hand
    setGrip(handL, run)
    setGrip(handR, lerp(run, -1, wave))
    handR.rotation.y = lerp(Math.PI / 2 + 0.15, Math.PI, wave)

    // Legs: idle shuffle → running gait (feet follow footPath via IK, soles
    // kept level, toes dipping a little in the swing).
    const shuffle = reducedMotion ? 0 : Math.sin(t * 1.75 + 1) * 0.06
    ;[
      [legL, pL, shuffle],
      [legR, pR, -shuffle],
    ].forEach(([leg, p, idle]) => {
      const { shin, foot } = leg.userData
      const f = footPath(p)
      const { hip, knee } = solveLeg(f.z, -(hipHeight - ANKLE_TO_SOLE) + f.lift)
      const hipRot = hip - lean // the legs inherit the body lean
      leg.rotation.x = lerp(idle, hipRot, run)
      shin.rotation.x = lerp(0, knee, run)
      foot.rotation.x = lerp(0, -(lean + hipRot + knee) + 0.35 * f.swing, run)
    })

    if (!reducedMotion) {
      if (t > nextBlink) {
        const k = (t - nextBlink) / 0.14
        eyes.scale.y = k < 1 ? Math.max(0.1, Math.abs(1 - 2 * k)) : 1
        if (k >= 1) nextBlink = t + 3 + Math.random() * 3
      }
    }

    renderer.render(scene, camera)
  }

  const start = () => renderer.setAnimationLoop(frame)
  const stop = () => renderer.setAnimationLoop(null)
  const onVisibility = () => (document.hidden ? stop() : start())
  document.addEventListener('visibilitychange', onVisibility)
  start()

  return {
    /** next: 'idle' | 'runLeft' | 'runRight' | 'wave'; speed: run speed on screen in px/s. */
    setMode(next, { speed } = {}) {
      mode = next
      if (speed) speedPx = speed
    },
    dispose() {
      stop()
      observer.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('visibilitychange', onVisibility)
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose()
        if (obj.material) {
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
          materials.forEach((m) => {
            if (m.map) m.map.dispose()
            m.dispose()
          })
        }
      })
      envTexture.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
