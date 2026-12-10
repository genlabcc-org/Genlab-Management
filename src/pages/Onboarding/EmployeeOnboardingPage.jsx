import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Camera,
  CheckCircle2,
  RotateCcw,
  ScanFace,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useOrganizations } from '../../hooks/useOrganizations.js'
import { DEPARTMENTS, EMPLOYMENT_TYPES, WORK_LOCATIONS } from '../../constants/employees.js'
import { nextEmployeeCodeFromList } from '../../services/db/employeesService.js'
import {
  canReachDevice,
  captureFaceFromHikvisionTerminal,
  loadDeviceConfig,
  pushSingleEmployeeToHikvision,
} from '../../services/hikvisionService.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import {
  buildEmploymentTransition,
  createInitialEmploymentHistory,
} from '../../utils/employmentHistory.js'
import { errorToast } from '../../utils/toast.js'
import { isValidEmail } from '../../utils/validators.js'
import Button from '../../components/common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import EmployeeOffboardingPanel from '../../components/employees/EmployeeOffboarding/EmployeeOffboardingPanel.jsx'
import styles from './EmployeeOnboardingPage.module.css'

const PHONE_PATTERN = /^[+\d][\d\s()-]{6,}$/

const SHIFT_PRESETS = [
  '09:00 AM - 06:00 PM',
  '09:30 AM - 06:30 PM',
  '10:00 AM - 07:00 PM',
  '02:00 PM - 11:00 PM',
  'Flexible',
]

function fileToJpegDataUrl(file) {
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
        canvas.getContext('2d').drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.86))
      }
      img.onerror = () => reject(new Error('Could not decode image file.'))
      img.src = reader.result
    }
    reader.onerror = () => reject(new Error('Could not read file.'))
    reader.readAsDataURL(file)
  })
}

const emptyForm = () => ({
  name: '',
  employeeId: '',
  designation: '',
  organizationId: '',
  department: '',
  employmentType: '',
  personalEmail: '',
  orgEmail: '',
  contactNumber: '',
  reportingTo: '',
  startDate: '',
  dob: '',
  shiftTiming: '',
  workLocation: 'Office',
  salary: '',
  syncToDevice: true,
})

function validate(values, existingEmails, existingCodes, isEditMode = false) {
  const errors = {}
  if (!values.name.trim()) errors.name = 'Name is required.'
  if (values.employeeId.trim() && existingCodes.has(values.employeeId.trim().toLowerCase())) {
    errors.employeeId = 'An employee with this Employee ID already exists.'
  }
  if (!values.designation.trim()) errors.designation = 'Designation is required.'
  if (!values.department) errors.department = 'Choose a team.'
  if (!values.employmentType) errors.employmentType = 'Choose an employment type.'
  if (values.personalEmail.trim() && !isValidEmail(values.personalEmail)) {
    errors.personalEmail = 'Enter a valid personal email address.'
  }
  if (!values.orgEmail.trim()) {
    if (!isEditMode) errors.orgEmail = 'Organizational Email ID is required.'
  } else if (!isValidEmail(values.orgEmail)) {
    errors.orgEmail = 'Enter a valid email address.'
  } else if (existingEmails.has(values.orgEmail.trim().toLowerCase())) {
    errors.orgEmail = 'An employee with this email already exists.'
  }
  if (!values.contactNumber.trim()) {
    if (!isEditMode) errors.contactNumber = 'Contact number is required.'
  } else if (!PHONE_PATTERN.test(values.contactNumber.trim())) {
    errors.contactNumber = 'Enter a valid contact number.'
  }
  if (!values.startDate) errors.startDate = 'Joining date is required.'
  if (!isEditMode && !values.dob) errors.dob = 'Date of birth is required.'
  if (!isEditMode && !values.shiftTiming.trim()) errors.shiftTiming = 'Shift timing is required.'
  if (!values.workLocation) errors.workLocation = 'Choose a work location.'
  if (values.salary !== '' && (Number.isNaN(Number(values.salary)) || Number(values.salary) < 0)) {
    errors.salary = 'Enter a valid salary amount.'
  }
  return errors
}

function formFromEmployee(emp) {
  if (!emp) return emptyForm()
  return {
    name: emp.name || '',
    employeeId: emp.code || '',
    designation: emp.role || '',
    organizationId: emp.organizationId || '',
    department: emp.department || '',
    employmentType: emp.type || 'Full-time',
    personalEmail: emp.personalEmail || '',
    orgEmail: emp.email || '',
    contactNumber: emp.phone || '',
    reportingTo: emp.reportingTo || '',
    startDate: emp.joinDate || '',
    dob: emp.dob || '',
    shiftTiming: emp.shiftTiming || '',
    workLocation: emp.location || 'Office',
    salary: emp.salary != null && emp.salary !== '' ? String(emp.salary) : '',
    syncToDevice: true,
  }
}

function EmployeeOnboardingPage() {
  const { id: editId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const isEditMode = Boolean(editId)
  const activeTab = !isEditMode && searchParams.get('tab') === 'offboarding' ? 'offboarding' : 'onboarding'
  const preselectedOffboardId = searchParams.get('employee') || ''
  const navigate = useNavigate()
  const { employees, addEmployee, updateEmployee, getNextPersonId } = useEmployees()
  const { organizations } = useOrganizations()

  const organizationOptions = useMemo(
    () =>
      organizations.map((org) => ({
        value: org.id,
        label: org.name,
        sublabel: org.location || '',
      })),
    [organizations],
  )

  const editingEmployee = useMemo(
    () => (editId ? employees.find((e) => e.id === editId) || null : null),
    [editId, employees],
  )

  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState({})

  const selectedOrgName = useMemo(
    () => organizations.find((o) => o.id === values.organizationId)?.name || '',
    [organizations, values.organizationId],
  )
  const suggestedEmployeeId = useMemo(
    () => nextEmployeeCodeFromList(employees, selectedOrgName),
    [employees, selectedOrgName],
  )
  const [photoBase64, setPhotoBase64] = useState('')
  const [photoLabel, setPhotoLabel] = useState('')
  const [loadedEditId, setLoadedEditId] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [capturingTerminal, setCapturingTerminal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')

  // Populate form once when editing an existing employee
  if (isEditMode && editingEmployee && loadedEditId !== editingEmployee.id) {
    setLoadedEditId(editingEmployee.id)
    setValues(formFromEmployee(editingEmployee))
    setPhotoBase64(editingEmployee.photoURL || '')
    setPhotoLabel(editingEmployee.photoURL ? 'Current profile photo' : '')
    setErrors({})
  }

  const fileInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const clearToast = useCallback(() => setToast(''), [])

  const existingEmails = useMemo(
    () =>
      new Set(
        employees
          .filter((e) => !editId || e.id !== editId)
          .map((e) => String(e.email || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    [employees, editId],
  )
  const existingCodes = useMemo(
    () =>
      new Set(
        employees
          .filter((e) => !editId || e.id !== editId)
          .map((e) => String(e.code || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    [employees, editId],
  )

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const jpeg = await fileToJpegDataUrl(file)
      setPhotoBase64(jpeg)
      setPhotoLabel(file.name)
      setErrors((prev) => ({ ...prev, photo: undefined }))
    } catch {
      setErrors((prev) => ({ ...prev, photo: 'Could not read the selected image.' }))
    }
  }

  const startCamera = async () => {
    setErrors((prev) => ({ ...prev, photo: undefined }))
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream
      })
    } catch {
      setErrors((prev) => ({
        ...prev,
        photo: 'Camera access denied or unavailable. Allow camera permission in your browser.',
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
    setPhotoBase64(canvas.toDataURL('image/jpeg', 0.88))
    setPhotoLabel('Camera snapshot')
    stopCamera()
  }

  const handleCaptureOnDevice = async () => {
    const cfg = loadDeviceConfig()
    if (!cfg.ip || !cfg.password) {
      setErrors((prev) => ({
        ...prev,
        photo: 'Configure your Hikvision terminal in Attendance → Biometric device first, or use Camera / Upload.',
      }))
      return
    }
    setCapturingTerminal(true)
    setErrors((prev) => ({ ...prev, photo: undefined }))
    try {
      const captured = await captureFaceFromHikvisionTerminal(cfg)
      if (captured) {
        setPhotoBase64(captured)
        setPhotoLabel('Captured on DS-K1T320EFWX')
      }
    } catch (err) {
      setErrors((prev) => ({ ...prev, photo: err.message || 'Could not capture on device.' }))
    }
    setCapturingTerminal(false)
  }

  const handleReset = () => {
    stopCamera()
    setValues(emptyForm())
    setErrors({})
    setPhotoBase64('')
    setPhotoLabel('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return

    const nextErrors = validate(values, existingEmails, existingCodes, isEditMode)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    stopCamera()
    setSaving(true)

    try {
      const selectedOrg = organizations.find((o) => o.id === values.organizationId) || null
      if (isEditMode && editingEmployee) {
        const customCode = values.employeeId.trim()
        const photoChanged = photoBase64 !== (editingEmployee.photoURL || '')
        const nextType = values.employmentType || 'Full-time'
        const typeChanged = Boolean(editingEmployee.type && editingEmployee.type !== nextType)
        const historyPatch = typeChanged
          ? buildEmploymentTransition(editingEmployee, {
              nextType,
              role: values.designation.trim(),
              salary: values.salary !== '' ? Number(values.salary) : '',
              note: 'Updated via profile edit',
            })
          : null

        const patch = {
          ...(customCode ? { code: customCode } : {}),
          name: values.name.trim(),
          role: values.designation.trim(),
          organizationId: selectedOrg?.id || values.organizationId || '',
          organization: selectedOrg?.name || (values.organizationId ? editingEmployee.organization || '' : ''),
          department: values.department,
          type: nextType,
          ...(historyPatch ? { employmentHistory: historyPatch.employmentHistory } : {}),
          personalEmail: values.personalEmail.trim().toLowerCase(),
          email: values.orgEmail.trim().toLowerCase(),
          phone: values.contactNumber.trim(),
          reportingTo: values.reportingTo.trim(),
          joinDate: values.startDate,
          dob: values.dob,
          shiftTiming: values.shiftTiming.trim(),
          location: values.workLocation,
          salary: values.salary !== '' ? Number(values.salary) : '',
          photoURL: photoBase64 || '',
          ...(photoBase64 ? { numOfFace: 1 } : {}),
        }

        await updateEmployee(editingEmployee.id, patch)

        const cfg = loadDeviceConfig()
        if (values.syncToDevice && canReachDevice(cfg)) {
          try {
            await pushSingleEmployeeToHikvision(
              cfg,
              { ...editingEmployee, ...patch },
              photoChanged && photoBase64 ? { faceBase64: photoBase64 } : {},
            )
            await updateEmployee(editingEmployee.id, {
              deviceSyncPending: false,
              pendingFaceBase64: '',
              deviceName: patch.name,
            })
          } catch {
            await updateEmployee(editingEmployee.id, {
              deviceSyncPending: true,
              ...(photoChanged && photoBase64 ? { pendingFaceBase64: photoBase64 } : {}),
            }).catch(() => {})
          }
        }

        navigate(`/employees/${editingEmployee.id}`, { replace: true })
        return
      }

      const customCode = values.employeeId.trim()
      // A fresh Person ID: deriving it from the employee code collided with other people.
      const assignedPersonId = getNextPersonId()

      const payload = {
        ...(customCode ? { code: customCode } : {}),
        name: values.name.trim(),
        role: values.designation.trim(),
        ...(selectedOrg ? { organizationId: selectedOrg.id, organization: selectedOrg.name } : {}),
        department: values.department,
        personalEmail: values.personalEmail.trim().toLowerCase(),
        email: values.orgEmail.trim().toLowerCase(),
        phone: values.contactNumber.trim(),
        reportingTo: values.reportingTo.trim(),
        joinDate: values.startDate,
        dob: values.dob,
        shiftTiming: values.shiftTiming.trim(),
        location: values.workLocation,
        ...(values.salary !== '' ? { salary: Number(values.salary) } : {}),
        type: values.employmentType || 'Full-time',
        employmentHistory: createInitialEmploymentHistory({
          type: values.employmentType || 'Full-time',
          role: values.designation.trim(),
          salary: values.salary !== '' ? Number(values.salary) : '',
          startDate: values.startDate,
        }),
        status: 'Active',
        devicePersonId: assignedPersonId,
        ...(photoBase64 ? { photoURL: photoBase64, numOfFace: 1 } : {}),
        ...(values.syncToDevice
          ? { deviceSyncPending: true, pendingFaceBase64: photoBase64 || '' }
          : {}),
      }

      const created = await addEmployee(payload)
      let savedEmployee = created
      let nextToast = `${created.name} (${created.code}) onboarded successfully.`

      const cfg = loadDeviceConfig()
      if (values.syncToDevice && canReachDevice(cfg)) {
        try {
          const { employeeNo, faceUploaded } = await pushSingleEmployeeToHikvision(cfg, created, {
            faceBase64: photoBase64,
          })
          const syncPatch = {
            devicePersonId: employeeNo,
            deviceSyncPending: false,
            pendingFaceBase64: '',
            deviceName: created.name,
          }
          await updateEmployee(created.id, syncPatch)
          savedEmployee = { ...created, ...syncPatch }
          nextToast = `${created.name} (${created.code}) onboarded & registered on DS-K1T320EFWX as #${employeeNo}${
            faceUploaded ? ' with face photo' : ''
          }.`
        } catch (devErr) {
          if (devErr.conflict) {
            const conflictPatch = {
              deviceSyncPending: false,
              deviceConflict: { nameOnDevice: devErr.nameOnDevice },
            }
            await updateEmployee(created.id, conflictPatch).catch(() => {})
            savedEmployee = { ...created, ...conflictPatch }
            nextToast = errorToast(
              `${created.name} was onboarded, but Person ID ${devErr.employeeNo} already belongs to "${devErr.nameOnDevice}" on the device. Nothing was changed there.`,
            )
          } else {
            nextToast = `${created.name} (${created.code}) onboarded & queued for DS-K1T320EFWX device sync.`
          }
        }
      }

      navigate(`/employees/${created.id}`, {
        state: { employee: savedEmployee, toast: nextToast },
      })
      return
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }

    setSaving(false)
  }

  return (
    <div className={styles.page}>
      {!isEditMode && (
        <TopbarActions>
          <Button variant="soft" onClick={() => navigate('/employees')}>
            View all employees
          </Button>
        </TopbarActions>
      )}

      {!isEditMode && (
        <div className={styles.modeTabs} role="tablist" aria-label="Onboarding or Offboarding">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'onboarding'}
            className={`${styles.modeTab} ${activeTab === 'onboarding' ? styles.modeTabActive : ''}`}
            onClick={() => setSearchParams({})}
          >
            <UserPlus size={15} />
            <span>Onboarding</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'offboarding'}
            className={`${styles.modeTab} ${activeTab === 'offboarding' ? styles.modeTabActive : ''}`}
            onClick={() => setSearchParams({ tab: 'offboarding' })}
          >
            <UserMinus size={15} />
            <span>Offboarding</span>
          </button>
        </div>
      )}

      {activeTab === 'offboarding' ? (
        <EmployeeOffboardingPanel
          initialEmployeeId={preselectedOffboardId}
          onNotify={setToast}
        />
      ) : (
      <form onSubmit={handleSubmit} noValidate className={styles.layout}>
        {/* Left column: Photo card */}
        <aside className={styles.photoCard}>
          <div className={styles.photoHeader}>
            <h2 className={styles.cardTitle}>Employee Photo</h2>
            <p className={styles.cardSub}>
              Used as profile picture and sent to the Hikvision face terminal.
            </p>
          </div>

          {cameraOpen ? (
            <div className={styles.cameraWrap}>
              <div className={styles.videoBox}>
                <video ref={videoRef} autoPlay playsInline muted className={styles.video} />
                <div className={styles.faceGuide} />
              </div>
              <div className={styles.cameraBtns}>
                <Button size="sm" icon={Camera} onClick={takeSnapshot}>
                  Take photo
                </Button>
                <Button size="sm" variant="soft" icon={X} onClick={stopCamera}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.avatarDrop}>
              {photoBase64 ? (
                <div className={styles.previewBox}>
                  <img src={photoBase64} alt="Employee preview" className={styles.previewImg} />
                  <button
                    type="button"
                    className={styles.clearBtn}
                    onClick={() => {
                      setPhotoBase64('')
                      setPhotoLabel('')
                    }}
                    title="Remove photo"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={styles.placeholder}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={26} />
                  <span>Click to upload image</span>
                  <small>JPG, PNG or WebP</small>
                </button>
              )}
              {photoLabel && <p className={styles.photoCaption}>{photoLabel}</p>}
            </div>
          )}

          {errors.photo && <p className={styles.photoError}>{errors.photo}</p>}

          <div className={styles.photoActions}>
            <Button
              variant="soft"
              size="sm"
              icon={Upload}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload image
            </Button>
            <Button variant="soft" size="sm" icon={Camera} onClick={startCamera}>
              Capture camera
            </Button>
            <Button
              variant="soft"
              size="sm"
              icon={ScanFace}
              onClick={handleCaptureOnDevice}
              disabled={capturingTerminal}
            >
              {capturingTerminal ? 'Capturing…' : 'Capture on device'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={handleFileChange}
            />
          </div>

          <label className={styles.syncToggle}>
            <input
              type="checkbox"
              name="syncToDevice"
              checked={Boolean(values.syncToDevice)}
              onChange={handleChange}
            />
            <span>Also register on Hikvision DS-K1T320EFWX device</span>
          </label>
        </aside>

        {/* Right column: Onboarding form */}
        <section className={styles.formCard}>
          <div className={styles.sectionBlock}>
            <h2 className={styles.sectionTitle}>Basic &amp; Role Information</h2>
            <div className={styles.grid}>
              <FormField label="Name" htmlFor="ob-name" error={errors.name} required>
                <TextInput
                  id="ob-name"
                  name="name"
                  placeholder="Full name"
                  value={values.name}
                  onChange={handleChange}
                  invalid={Boolean(errors.name)}
                />
              </FormField>

              <FormField
                label="Employee ID"
                htmlFor="ob-employeeId"
                error={errors.employeeId}
              >
                <TextInput
                  id="ob-employeeId"
                  name="employeeId"
                  placeholder={isEditMode ? 'e.g. GL-019' : `Auto: ${suggestedEmployeeId}`}
                  value={values.employeeId}
                  onChange={handleChange}
                  invalid={Boolean(errors.employeeId)}
                />
              </FormField>

              <FormField
                label="Designation"
                htmlFor="ob-designation"
                error={errors.designation}
                required
              >
                <TextInput
                  id="ob-designation"
                  name="designation"
                  placeholder="e.g. Software Developer"
                  value={values.designation}
                  onChange={handleChange}
                  invalid={Boolean(errors.designation)}
                />
              </FormField>

              <FormField
                label="Organization"
                htmlFor="ob-organization"
                hint={
                  organizationOptions.length === 0
                    ? 'Create organizations under Administration → Organizations'
                    : undefined
                }
              >
                <SelectInput
                  id="ob-organization"
                  name="organizationId"
                  placeholder={
                    organizationOptions.length ? 'Select organization' : 'No organizations created yet'
                  }
                  value={values.organizationId}
                  onChange={handleChange}
                  options={organizationOptions}
                  disabled={!organizationOptions.length}
                />
              </FormField>

              <FormField
                label="Team"
                htmlFor="ob-department"
                error={errors.department}
                required
              >
                <SelectInput
                  id="ob-department"
                  name="department"
                  placeholder="Select team"
                  value={values.department}
                  onChange={handleChange}
                  options={DEPARTMENTS}
                  invalid={Boolean(errors.department)}
                />
              </FormField>

              <FormField
                label="Employment Type"
                htmlFor="ob-employmentType"
                error={errors.employmentType}
                required
              >
                <SelectInput
                  id="ob-employmentType"
                  name="employmentType"
                  placeholder="Select employment type"
                  value={values.employmentType}
                  onChange={handleChange}
                  options={
                    values.employmentType && !EMPLOYMENT_TYPES.includes(values.employmentType)
                      ? [values.employmentType, ...EMPLOYMENT_TYPES]
                      : EMPLOYMENT_TYPES
                  }
                  invalid={Boolean(errors.employmentType)}
                />
              </FormField>
            </div>
          </div>

          <div className={styles.sectionBlock}>
            <h2 className={styles.sectionTitle}>Contact Details</h2>
            <div className={styles.grid}>
              <FormField
                label="Personal Email ID"
                htmlFor="ob-personalEmail"
                error={errors.personalEmail}
              >
                <TextInput
                  id="ob-personalEmail"
                  name="personalEmail"
                  type="email"
                  placeholder="personal@gmail.com"
                  value={values.personalEmail}
                  onChange={handleChange}
                  invalid={Boolean(errors.personalEmail)}
                />
              </FormField>

              <FormField
                label="Organizational Email ID"
                htmlFor="ob-orgEmail"
                error={errors.orgEmail}
                required
              >
                <TextInput
                  id="ob-orgEmail"
                  name="orgEmail"
                  type="email"
                  placeholder="name@genlab.io"
                  value={values.orgEmail}
                  onChange={handleChange}
                  invalid={Boolean(errors.orgEmail)}
                />
              </FormField>

              <FormField
                label="Contact number"
                htmlFor="ob-contactNumber"
                error={errors.contactNumber}
                required
              >
                <TextInput
                  id="ob-contactNumber"
                  name="contactNumber"
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={values.contactNumber}
                  onChange={handleChange}
                  invalid={Boolean(errors.contactNumber)}
                />
              </FormField>

              <FormField label="Reporting to" htmlFor="ob-reportingTo">
                <TextInput
                  id="ob-reportingTo"
                  name="reportingTo"
                  list="reporting-to-list"
                  placeholder="Manager or team lead"
                  value={values.reportingTo}
                  onChange={handleChange}
                />
                <datalist id="reporting-to-list">
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.name} />
                  ))}
                </datalist>
              </FormField>
            </div>
          </div>

          <div className={styles.sectionBlock}>
            <h2 className={styles.sectionTitle}>Dates, Shift &amp; Work Location</h2>
            <div className={styles.grid}>
              <FormField label="Joining date" htmlFor="ob-startDate" error={errors.startDate} required>
                <TextInput
                  id="ob-startDate"
                  name="startDate"
                  type="date"
                  value={values.startDate}
                  onChange={handleChange}
                  invalid={Boolean(errors.startDate)}
                />
              </FormField>

              <FormField label="DOB" htmlFor="ob-dob" error={errors.dob} required>
                <TextInput
                  id="ob-dob"
                  name="dob"
                  type="date"
                  value={values.dob}
                  onChange={handleChange}
                  invalid={Boolean(errors.dob)}
                />
              </FormField>

              <FormField
                label="Shift timing"
                htmlFor="ob-shiftTiming"
                error={errors.shiftTiming}
                required={!isEditMode}
              >
                <SelectInput
                  id="ob-shiftTiming"
                  name="shiftTiming"
                  placeholder="Select shift timing"
                  value={values.shiftTiming}
                  onChange={handleChange}
                  options={
                    values.shiftTiming && !SHIFT_PRESETS.includes(values.shiftTiming)
                      ? [values.shiftTiming, ...SHIFT_PRESETS]
                      : SHIFT_PRESETS
                  }
                  invalid={Boolean(errors.shiftTiming)}
                />
              </FormField>

              <FormField
                label="Work Location"
                htmlFor="ob-workLocation"
                error={errors.workLocation}
                required
              >
                <SelectInput
                  id="ob-workLocation"
                  name="workLocation"
                  value={values.workLocation}
                  onChange={handleChange}
                  options={WORK_LOCATIONS}
                  invalid={Boolean(errors.workLocation)}
                />
              </FormField>

              <FormField
                label={
                  values.employmentType === 'Intern' || values.employmentType === 'Trainee'
                    ? 'Stipend / Salary'
                    : 'Salary'
                }
                htmlFor="ob-salary"
                error={errors.salary}
              >
                <TextInput
                  id="ob-salary"
                  name="salary"
                  type="number"
                  min="0"
                  placeholder="e.g. 25000"
                  value={values.salary}
                  onChange={handleChange}
                  invalid={Boolean(errors.salary)}
                />
              </FormField>
            </div>
          </div>

          <footer className={styles.formFooter}>
            {isEditMode ? (
              <Button
                variant="soft"
                onClick={() => navigate(`/employees/${editId}`)}
                disabled={saving}
              >
                Cancel
              </Button>
            ) : (
              <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
                Reset form
              </Button>
            )}
            <Button type="submit" icon={saving ? CheckCircle2 : UserPlus} disabled={saving}>
              {saving
                ? isEditMode
                  ? 'Saving…'
                  : 'Onboarding…'
                : isEditMode
                  ? 'Save changes'
                  : 'Complete onboarding'}
            </Button>
          </footer>
        </section>
      </form>
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default EmployeeOnboardingPage
