import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ScanFace, Trash2, Upload, UserPlus, X } from 'lucide-react'
import {
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  WORK_LOCATIONS,
} from '../../../constants/employees.js'
import {
  captureFaceFromHikvisionTerminal,
  loadDeviceConfig,
} from '../../../services/hikvisionService.js'
import { toISODate } from '../../../utils/date.js'
import { isValidEmail } from '../../../utils/validators.js'
import Button from '../../common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from './AddEmployeeModal.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

/** Converts an uploaded image file into a <= 600px JPEG base64 data URL accepted by Hikvision FDLib. */
function fileToHikvisionJpeg(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 600
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          } else {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.onerror = () => reject(new Error('Could not decode image file.'))
      img.src = reader.result
    }
    reader.onerror = () => reject(new Error('Could not read file.'))
    reader.readAsDataURL(file)
  })
}

const emptyForm = () => ({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  department: '',
  role: '',
  type: 'Full-time',
  location: 'Office',
  joinDate: toISODate(),
  status: 'Active',
  devicePersonId: '',
  syncToDevice: true,
})

function validate(values, existingEmails) {
  const errors = {}
  if (!values.firstName.trim()) errors.firstName = 'First name is required.'
  if (!values.lastName.trim()) errors.lastName = 'Last name is required.'
  if (!values.email.trim()) errors.email = 'Work email is required.'
  else if (!isValidEmail(values.email)) errors.email = 'Enter a valid email address.'
  else if (existingEmails.has(values.email.trim().toLowerCase()))
    errors.email = 'An employee with this email already exists.'
  if (values.phone && !PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = 'Enter a valid phone number.'
  if (!values.department) errors.department = 'Choose a team.'
  if (!values.role.trim()) errors.role = 'Job title is required.'
  if (!values.joinDate) errors.joinDate = 'Joining date is required.'
  return errors
}

function AddEmployeeModal({ open, onClose, onSubmit, existingEmails }) {
  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [faceBase64, setFaceBase64] = useState('')
  const [faceFileName, setFaceFileName] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [capturingTerminal, setCapturingTerminal] = useState(false)
  const faceInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }, [])

  useEffect(() => {
    if (!open) stopCamera()
    return () => stopCamera()
  }, [open, stopCamera])

  const startCamera = async () => {
    setErrors((prev) => ({ ...prev, face: undefined }))
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      })
    } catch {
      setErrors((prev) => ({
        ...prev,
        face: 'Camera access denied or unavailable. Allow camera permission in your browser.',
      }))
    }
  }

  const takeSnapshot = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const size = Math.min(video.videoWidth, video.videoHeight)
    const sx = Math.floor((video.videoWidth - size) / 2)
    const sy = Math.floor((video.videoHeight - size) / 2)
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 600
    const ctx = canvas.getContext('2d')
    ctx.translate(600, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 600, 600)
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88)
    setFaceBase64(jpegDataUrl)
    setFaceFileName('Camera snapshot')
    stopCamera()
  }

  const handleCaptureFromTerminal = async () => {
    const cfg = loadDeviceConfig()
    if (!cfg.ip || !cfg.password) {
      setErrors((prev) => ({
        ...prev,
        face: 'Configure terminal IP & password in Attendance → Biometric device first, or use Camera.',
      }))
      return
    }
    setCapturingTerminal(true)
    setErrors((prev) => ({ ...prev, face: undefined }))
    try {
      const captured = await captureFaceFromHikvisionTerminal(cfg)
      if (captured) {
        setFaceBase64(captured)
        setFaceFileName('Captured on DS-K1T320EFWX')
      }
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        face: err.message || 'Could not capture from terminal camera.',
      }))
    }
    setCapturingTerminal(false)
  }

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const handleFaceFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const jpegDataUrl = await fileToHikvisionJpeg(file)
      setFaceBase64(jpegDataUrl)
      setFaceFileName(file.name)
      setErrors((prev) => ({ ...prev, face: undefined }))
    } catch {
      setErrors((prev) => ({ ...prev, face: 'Could not process face photo.' }))
    }
  }

  const close = () => {
    stopCamera()
    setValues(emptyForm())
    setErrors({})
    setFaceBase64('')
    setFaceFileName('')
    onClose()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validate(values, existingEmails)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    stopCamera()
    const { firstName, lastName, syncToDevice, devicePersonId, ...rest } = values
    const cleanPersonId = String(devicePersonId || '').trim()
    setSaving(true)
    // onSubmit saves to Firestore and optionally pushes to the Hikvision DS-K1T320EFWX terminal.
    const ok = await onSubmit(
      {
        ...rest,
        name: `${firstName.trim()} ${lastName.trim()}`,
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        role: values.role.trim(),
        ...(cleanPersonId ? { devicePersonId: cleanPersonId } : {}),
        ...(faceBase64 ? { photoURL: faceBase64, numOfFace: 1 } : {}),
      },
      {
        syncToDevice,
        faceBase64,
      },
    )
    setSaving(false)
    if (ok === false) return
    setValues(emptyForm())
    setErrors({})
    setFaceBase64('')
    setFaceFileName('')
  }

  const field = (name, label, input, { required, hint, wide } = {}) => (
    <FormField
      label={label}
      htmlFor={`emp-${name}`}
      error={errors[name]}
      required={required}
      hint={hint}
      className={wide ? styles.wide : ''}
    >
      {input}
    </FormField>
  )

  const text = (name, props = {}) => (
    <TextInput
      id={`emp-${name}`}
      name={name}
      value={values[name]}
      onChange={handleChange}
      invalid={Boolean(errors[name])}
      {...props}
    />
  )

  const select = (name, options, props = {}) => (
    <SelectInput
      id={`emp-${name}`}
      name={name}
      value={values[name]}
      onChange={handleChange}
      options={options}
      invalid={Boolean(errors[name])}
      {...props}
    />
  )

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add new employee"
      subtitle="An employee ID is generated automatically when you save."
      footer={
        <>
          <Button variant="soft" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="add-employee-form" icon={UserPlus} disabled={saving}>
            {saving ? 'Saving…' : 'Add employee'}
          </Button>
        </>
      }
    >
      <form id="add-employee-form" onSubmit={handleSubmit} noValidate className={styles.form}>
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Personal details</h3>
          <div className={styles.grid}>
            {field('firstName', 'First name', text('firstName', { placeholder: 'e.g. Sarah', autoFocus: true }), { required: true })}
            {field('lastName', 'Last name', text('lastName', { placeholder: 'e.g. Liu' }), { required: true })}
            {field('email', 'Work email', text('email', { type: 'email', placeholder: 'name@genlab.io' }), { required: true })}
            {field('phone', 'Phone', text('phone', { type: 'tel', placeholder: '+1 415 555 0100' }), { hint: 'Optional' })}
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Job details</h3>
          <div className={styles.grid}>
            {field('department', 'Team', select('department', DEPARTMENTS, { placeholder: 'Select team' }), { required: true })}
            {field('role', 'Job title', text('role', { placeholder: 'e.g. Frontend Engineer' }), { required: true })}
            {field('type', 'Employment type', select('type', EMPLOYMENT_TYPES))}
            {field('location', 'Work location', select('location', WORK_LOCATIONS))}
            {field('joinDate', 'Joining date', text('joinDate', { type: 'date' }), { required: true })}
            {field('status', 'Status', select('status', EMPLOYEE_STATUSES.map((s) => s.value)))}
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Biometric terminal (Hikvision DS-K1T320EFWX)</h3>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              name="syncToDevice"
              checked={Boolean(values.syncToDevice)}
              onChange={handleChange}
            />
            <ScanFace size={16} />
            <span>Automatically register this person on the Hikvision DS-K1T320EFWX device</span>
          </label>

          {values.syncToDevice && (
            <div className={styles.grid}>
              {field(
                'devicePersonId',
                'Terminal Person ID (optional)',
                text('devicePersonId', { placeholder: 'Auto (e.g. 1, 2, 3…)' }),
                { hint: 'Leave blank to use employee number' },
              )}
              <FormField
                label="Face recognition photo (sent to DS-K1T320EFWX)"
                htmlFor="emp-face-upload"
                hint={faceFileName || 'Capture with camera, snap on device, or upload a photo'}
                error={errors.face}
                className={styles.wide}
              >
                <div className={styles.faceSection}>
                  {cameraOpen ? (
                    <div className={styles.cameraBox}>
                      <div className={styles.videoWrap}>
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className={styles.video}
                        />
                        <div className={styles.faceGuide} />
                      </div>
                      <div className={styles.cameraActions}>
                        <Button size="sm" icon={Camera} onClick={takeSnapshot}>
                          Take photo
                        </Button>
                        <Button size="sm" variant="soft" icon={X} onClick={stopCamera}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.faceUploadRow}>
                      {faceBase64 && (
                        <div className={styles.previewWrap}>
                          <img src={faceBase64} alt="Face preview" className={styles.facePreview} />
                          <button
                            type="button"
                            className={styles.clearFaceBtn}
                            onClick={() => {
                              setFaceBase64('')
                              setFaceFileName('')
                            }}
                            title="Remove photo"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                      <Button variant="soft" size="sm" icon={Camera} onClick={startCamera}>
                        {faceBase64 ? 'Retake with camera' : 'Capture photo'}
                      </Button>
                      <Button
                        variant="soft"
                        size="sm"
                        icon={ScanFace}
                        onClick={handleCaptureFromTerminal}
                        disabled={capturingTerminal}
                      >
                        {capturingTerminal ? 'Capturing on device…' : 'Capture on device'}
                      </Button>
                      <Button
                        variant="soft"
                        size="sm"
                        icon={Upload}
                        onClick={() => faceInputRef.current?.click()}
                      >
                        Upload file
                      </Button>
                      <input
                        ref={faceInputRef}
                        id="emp-face-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={handleFaceFile}
                      />
                    </div>
                  )}
                </div>
              </FormField>
            </div>
          )}
        </section>
      </form>
    </Modal>
  )
}

export default AddEmployeeModal
