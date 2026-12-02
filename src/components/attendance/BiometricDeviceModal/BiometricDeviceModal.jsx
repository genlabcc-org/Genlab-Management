import { useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Copy,
  Fingerprint,
  RefreshCw,
  ScanFace,
  Send,
  Upload,
  Users,
  Wifi,
} from 'lucide-react'
import {
  getEmployeePersonId,
  listHikvisionUsers,
  matchPunchToEmployee,
  parseHikvisionCsvLog,
  pullHikvisionAttendance,
  pushEmployeesToHikvision,
  saveDeviceConfig,
  sendTestCloudWebhookPunch,
  testHikvisionConnection,
} from '../../../services/hikvisionService.js'
import { currentTime, formatTime12h } from '../../../utils/date.js'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import { FormField, SelectInput, TextInput } from '../../common/FormField/FormField.jsx'
import Modal from '../../common/Modal/Modal.jsx'
import styles from './BiometricDeviceModal.module.css'

const TABS = [
  { id: 'cloud', label: 'Cloud Push (Outside Access)', icon: Cloud },
  { id: 'sync', label: 'Sync / Import', icon: RefreshCw },
  { id: 'connection', label: 'LAN Connection', icon: Wifi },
  { id: 'users', label: 'Employee IDs', icon: Users },
]

function BiometricDeviceModal({
  open,
  onClose,
  selectedDate,
  config,
  onConfigChange,
  employees,
  onUpdateEmployee,
  onIngestPunches,
  onFullDeviceImport,
  onNotify,
}) {
  const [tab, setTab] = useState('sync')
  const [startDate, setStartDate] = useState(selectedDate)
  const [endDate, setEndDate] = useState(selectedDate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [previewPunches, setPreviewPunches] = useState(null)
  const [deviceUsers, setDeviceUsers] = useState(null)
  const [editingIds, setEditingIds] = useState({})
  const [testEmpId, setTestEmpId] = useState('')
  const [testTime, setTestTime] = useState(currentTime)
  const [testMode, setTestMode] = useState('Face')
  const fileInputRef = useRef(null)

  const defaultHost =
    config.cloudDomain?.trim() ||
    (typeof window !== 'undefined' ? window.location.host : 'your-app.vercel.app')
  const webhookPath = config.webhookToken?.trim()
    ? `/api/hikvision/webhook?token=${encodeURIComponent(config.webhookToken.trim())}`
    : '/api/hikvision/webhook'
  const fullWebhookUrl = `${
    defaultHost.includes('localhost') || defaultHost.startsWith('192.168.') ? 'http' : 'https'
  }://${defaultHost}${webhookPath}`

  const copyValue = (label, text) => {
    navigator.clipboard?.writeText(text)
    onNotify?.(`Copied ${label} to clipboard.`)
  }

  const handleTestCloudPunch = async () => {
    const emp = employees.find((e) => e.id === testEmpId) || employees[0]
    if (!emp) {
      setError('Add at least one employee first to test a cloud punch.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await sendTestCloudWebhookPunch(config, {
        employee: emp,
        date: selectedDate,
        time: testTime || currentTime(),
        verifyMode: testMode,
      })
      if (!res.syncedToSupabase && res.punch) {
        await onIngestPunches([res.punch])
      }
      onNotify?.(
        `Cloud punch received for ${emp.name} (${testMode} at ${formatTime12h(testTime)}) and saved to Supabase!`,
      )
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const updateField = (e) => {
    const { name, value, type, checked } = e.target
    const next = { ...config, [name]: type === 'checkbox' ? checked : value }
    onConfigChange(next)
    saveDeviceConfig(next)
    if (error) setError('')
  }

  const handleTestConnection = async () => {
    setBusy(true)
    setError('')
    try {
      const info = await testHikvisionConnection(config)
      const next = { ...config, deviceInfo: info }
      onConfigChange(next)
      saveDeviceConfig(next)
      if (onFullDeviceImport) {
        const { dump, summary } = await onFullDeviceImport(next)
        setDeviceUsers(dump.users)
        setPreviewPunches(dump.punches)
        onNotify?.(
          `Connected to ${info.model} & imported ${dump.users.length} user${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) + ${summary.matchedPunches} punch${summary.matchedPunches === 1 ? '' : 'es'}!`,
        )
      } else {
        onNotify?.(`Connected to ${info.model} (${info.serialNumber}).`)
      }
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const handleImportAllFromDevice = async () => {
    if (!onFullDeviceImport) return
    setBusy(true)
    setError('')
    try {
      const { dump, summary } = await onFullDeviceImport(config)
      setDeviceUsers(dump.users)
      setPreviewPunches(dump.punches)
      onNotify?.(
        `Imported ${dump.users.length} device user${dump.users.length === 1 ? '' : 's'} (${summary.importedEmployees} new) and ${summary.matchedPunches} attendance event${summary.matchedPunches === 1 ? '' : 's'}!`,
      )
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const handlePullEvents = async () => {
    setBusy(true)
    setError('')
    try {
      const punches = await pullHikvisionAttendance(config, {
        startDate: startDate || selectedDate,
        endDate: endDate || startDate || selectedDate,
      })
      setPreviewPunches(punches)
      if (!punches.length) {
        onNotify?.('No biometric punches found on the terminal for the selected date range.')
      }
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const handleApplyPunches = async (punchesToApply) => {
    const list = punchesToApply || previewPunches || []
    if (!list.length) return
    setBusy(true)
    setError('')
    try {
      const { matchedPunches, updatedRecords } = await onIngestPunches(list)
      const next = { ...config, lastSyncAt: new Date().toISOString() }
      onConfigChange(next)
      saveDeviceConfig(next)
      setPreviewPunches(null)
      onNotify?.(
        `Synced ${matchedPunches} punch${matchedPunches === 1 ? '' : 'es'} across ${updatedRecords} attendance record${updatedRecords === 1 ? '' : 's'}.`,
      )
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to save attendance records.')
    }
    setBusy(false)
  }

  const handleCsvUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseHikvisionCsvLog(text)
      if (!parsed.length) {
        setError('Could not find valid Person ID / Date / Time rows in the uploaded CSV file.')
        return
      }
      setError('')
      setPreviewPunches(parsed)
    } catch {
      setError('Failed to read the CSV file.')
    }
  }

  const handleFetchDeviceUsers = async () => {
    setBusy(true)
    setError('')
    try {
      const users = await listHikvisionUsers(config)
      setDeviceUsers(users)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const handlePushEmployees = async () => {
    setBusy(true)
    setError('')
    try {
      // Only linked employees with no open conflict; the device rejects anything unsafe.
      const candidates = employees.filter(
        (e) => e.status !== 'Inactive' && getEmployeePersonId(e) && !e.deviceConflict,
      )
      const results = await pushEmployeesToHikvision(config, candidates)
      for (const result of results) {
        const emp = candidates.find((e) => getEmployeePersonId(e) === result.employeeNo)
        if (!emp) continue
        if (result.ok) {
          await onUpdateEmployee(emp.id, { deviceName: emp.name, deviceSyncPending: false, deviceConflict: null })
        } else if (result.conflict) {
          await onUpdateEmployee(emp.id, { deviceConflict: { nameOnDevice: result.nameOnDevice } })
        }
      }
      const okCount = results.filter((r) => r.ok).length
      const conflictCount = results.filter((r) => r.conflict).length
      const skipped = employees.filter((e) => e.status !== 'Inactive').length - candidates.length
      onNotify?.(
        `Synced ${okCount} of ${results.length} employees.` +
          (conflictCount ? ` ${conflictCount} left unchanged because the ID belongs to someone else on the device.` : '') +
          (skipped ? ` ${skipped} skipped (no Person ID or an open conflict).` : ''),
      )
      await handleFetchDeviceUsers()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const handleSavePersonId = async (emp) => {
    const nextId = editingIds[emp.id]
    if (nextId === undefined) return
    const trimmed = nextId.trim()
    const holder = employees.find(
      (e) => e.id !== emp.id && trimmed && getEmployeePersonId(e).toLowerCase() === trimmed.toLowerCase(),
    )
    if (holder) {
      setError(`Person ID ${trimmed} is already used by ${holder.name}.`)
      return
    }
    try {
      await onUpdateEmployee(emp.id, { devicePersonId: trimmed, deviceName: '', deviceConflict: null })
      setEditingIds((prev) => {
        const copy = { ...prev }
        delete copy[emp.id]
        return copy
      })
      onNotify?.(`Updated Person ID for ${emp.name}.`)
    } catch (err) {
      setError(err.message || 'Failed to update Person ID.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Hikvision MinMoe DS-K1T320EFWX"
      subtitle="Face & Fingerprint Attendance Terminal Integration (ISAPI)"
      width={720}
      footer={
        <>
          <Button variant="soft" onClick={onClose}>
            Close
          </Button>
          {tab === 'connection' && (
            <Button icon={Wifi} onClick={handleTestConnection} disabled={busy}>
              {busy ? 'Connecting…' : 'Test connection'}
            </Button>
          )}
          {tab === 'sync' && previewPunches?.length > 0 && (
            <Button
              icon={CheckCircle2}
              onClick={() => handleApplyPunches(previewPunches)}
              disabled={busy}
            >
              {busy ? 'Saving…' : `Apply ${previewPunches.length} punches`}
            </Button>
          )}
        </>
      }
    >
      <div className={styles.container}>
        <div className={styles.deviceBanner}>
          <div className={styles.deviceIcon}>
            <ScanFace size={22} />
          </div>
          <div className={styles.deviceMeta}>
            <div className={styles.deviceTitleRow}>
              <p className={styles.deviceName}>
                {config.deviceInfo?.deviceName || 'Hikvision DS-K1T320EFWX'}
              </p>
              <div className={styles.bannerRight}>
                <Badge tone={config.deviceInfo ? 'success' : 'neutral'}>
                  {config.deviceInfo ? 'Verified on LAN' : `${config.ip}:${config.port}`}
                </Badge>
                <Button
                  size="sm"
                  icon={RefreshCw}
                  onClick={handleImportAllFromDevice}
                  disabled={busy}
                >
                  {busy ? 'Syncing all data…' : 'Import all device data'}
                </Button>
              </div>
            </div>
            <p className={styles.deviceSub}>
              Model: <strong>{config.deviceInfo?.model || 'DS-K1T320EFWX'}</strong>
              {config.deviceInfo?.serialNumber ? ` · SN: ${config.deviceInfo.serialNumber}` : ''}
              {config.lastSyncAt
                ? ` · Last synced ${new Date(config.lastSyncAt).toLocaleTimeString('en-US', {
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                  })}`
                : ''}
            </p>
          </div>
        </div>

        <div className={styles.tabs} role="tablist">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`${styles.tabBtn} ${tab === id ? styles.tabActive : ''}`}
              onClick={() => {
                setTab(id)
                setError('')
              }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className={styles.errorBox}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {tab === 'cloud' && (
          <div className={styles.section}>
            <div className={styles.cloudHero}>
              <p className={styles.cloudTitle}>
                Direct Cloud Push — Check Attendance From Anywhere Outside
              </p>
              <p className={styles.cloudDesc}>
                Configure your office <strong>Hikvision DS-K1T320EFWX</strong> terminal once to push
                events to the Cloud Webhook below. Every time an employee scans their face or
                fingerprint at the office, the terminal sends the punch over the internet straight
                into <strong>Supabase</strong> — no office PC required.
              </p>
            </div>

            <div className={styles.grid}>
              <FormField
                label="Your Deployed Cloud Domain"
                htmlFor="hik-cloud-domain"
                hint="e.g. genlab-management.vercel.app"
              >
                <TextInput
                  id="hik-cloud-domain"
                  name="cloudDomain"
                  placeholder={
                    typeof window !== 'undefined' ? window.location.host : 'your-app.vercel.app'
                  }
                  value={config.cloudDomain || ''}
                  onChange={updateField}
                />
              </FormField>

              <FormField
                label="Webhook Secret Token (optional)"
                htmlFor="hik-webhook-token"
                hint="Matches HIKVISION_WEBHOOK_TOKEN env var"
              >
                <TextInput
                  id="hik-webhook-token"
                  name="webhookToken"
                  placeholder="Optional security token"
                  value={config.webhookToken || ''}
                  onChange={updateField}
                />
              </FormField>
            </div>

            <div className={styles.webhookCard}>
              <p className={styles.guideTitle}>
                Enter these in Hikvision Web UI → Network → Advanced → HTTP Listening (Alarm Host)
              </p>
              <div className={styles.kvList}>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>Destination IP / Hostname</span>
                  <code className={styles.kvCode}>{defaultHost.split(':')[0]}</code>
                  <Button
                    size="sm"
                    variant="soft"
                    icon={Copy}
                    onClick={() => copyValue('Hostname', defaultHost.split(':')[0])}
                  >
                    Copy
                  </Button>
                </div>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>URL Path</span>
                  <code className={styles.kvCode}>{webhookPath}</code>
                  <Button
                    size="sm"
                    variant="soft"
                    icon={Copy}
                    onClick={() => copyValue('Webhook Path', webhookPath)}
                  >
                    Copy
                  </Button>
                </div>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>Port &amp; Protocol</span>
                  <code className={styles.kvCode}>
                    {defaultHost.includes(':')
                      ? `${defaultHost.split(':')[1]} (HTTP)`
                      : '443 (HTTPS) or 80 (HTTP)'}
                  </code>
                  <Button
                    size="sm"
                    variant="soft"
                    icon={Copy}
                    onClick={() => copyValue('Full Webhook URL', fullWebhookUrl)}
                  >
                    Copy full URL
                  </Button>
                </div>
              </div>
            </div>

            <div className={styles.testCard}>
              <p className={styles.guideTitle}>
                <Send size={14} />
                Test Direct Cloud Webhook Punch (Simulates DS-K1T320EFWX Face/Fingerprint Scan)
              </p>
              <div className={styles.testRow}>
                <SelectInput
                  id="test-emp"
                  value={testEmpId || employees[0]?.id || ''}
                  onChange={(e) => setTestEmpId(e.target.value)}
                  options={employees.map((e) => ({
                    value: e.id,
                    label: `${e.name} (#${getEmployeePersonId(e)})`,
                  }))}
                />
                <TextInput
                  id="test-time"
                  type="time"
                  value={testTime}
                  onChange={(e) => setTestTime(e.target.value)}
                />
                <SelectInput
                  id="test-mode"
                  value={testMode}
                  onChange={(e) => setTestMode(e.target.value)}
                  options={['Face', 'Fingerprint', 'Card']}
                />
                <Button
                  icon={Send}
                  onClick={handleTestCloudPunch}
                  disabled={busy || !employees.length}
                >
                  {busy ? 'Sending…' : 'Send test punch'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {tab === 'sync' && (
          <div className={styles.section}>
            <div className={styles.syncRow}>
              <FormField label="From date" htmlFor="hik-start-date">
                <TextInput
                  id="hik-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </FormField>
              <FormField label="To date" htmlFor="hik-end-date">
                <TextInput
                  id="hik-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </FormField>
              <div className={styles.syncActions}>
                <Button icon={RefreshCw} onClick={handlePullEvents} disabled={busy}>
                  {busy ? 'Fetching…' : 'Pull from terminal'}
                </Button>
                <Button
                  variant="soft"
                  icon={Upload}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                >
                  Import USB / CSV
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.tsv"
                  hidden
                  onChange={handleCsvUpload}
                />
              </div>
            </div>

            {previewPunches && (
              <div className={styles.previewBox}>
                <div className={styles.previewHead}>
                  <p className={styles.previewTitle}>
                    Fetched {previewPunches.length} biometric event
                    {previewPunches.length === 1 ? '' : 's'}
                  </p>
                  {previewPunches.length > 0 && (
                    <span className={styles.previewHint}>
                      First punch sets Check-in · Latest punch sets Check-out
                    </span>
                  )}
                </div>

                {previewPunches.length === 0 ? (
                  <p className={styles.emptyText}>
                    No events returned by the terminal for this date range.
                  </p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Person ID</th>
                          <th>Device Name</th>
                          <th>Matched GenLab Employee</th>
                          <th>Date &amp; Time</th>
                          <th>Mode</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewPunches.map((p, idx) => {
                          const matched = matchPunchToEmployee(p, employees)
                          return (
                            <tr key={`${p.employeeNo}-${p.timestamp}-${idx}`}>
                              <td className={styles.mono}>{p.employeeNo || '—'}</td>
                              <td>{p.name || '—'}</td>
                              <td>
                                {matched ? (
                                  <Badge tone="success">
                                    {matched.name} ({matched.code})
                                  </Badge>
                                ) : (
                                  <Badge tone="warning">Unmatched ID</Badge>
                                )}
                              </td>
                              <td className={styles.mono}>
                                {p.date} · {formatTime12h(p.time)}
                              </td>
                              <td>
                                <Badge tone="info">{p.verifyMode || 'Face'}</Badge>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'connection' && (
          <div className={styles.section}>
            <div className={styles.grid}>
              <FormField
                label="Terminal IP address"
                htmlFor="hik-ip"
                hint="Check on device: Device Info → Network"
                required
              >
                <TextInput
                  id="hik-ip"
                  name="ip"
                  placeholder="192.168.1.64"
                  value={config.ip}
                  onChange={updateField}
                />
              </FormField>

              <FormField label="HTTP Port" htmlFor="hik-port" hint="Default is 80">
                <TextInput
                  id="hik-port"
                  name="port"
                  placeholder="80"
                  value={config.port}
                  onChange={updateField}
                />
              </FormField>

              <FormField label="Protocol" htmlFor="hik-protocol">
                <SelectInput
                  id="hik-protocol"
                  name="protocol"
                  value={config.protocol || 'http'}
                  onChange={updateField}
                  options={['http', 'https']}
                />
              </FormField>

              <FormField label="Admin username" htmlFor="hik-username" required>
                <TextInput
                  id="hik-username"
                  name="username"
                  placeholder="admin"
                  value={config.username}
                  onChange={updateField}
                />
              </FormField>

              <FormField
                label="Activation password"
                htmlFor="hik-password"
                hint="Set during SADP / Web activation"
                required
              >
                <TextInput
                  id="hik-password"
                  name="password"
                  type="password"
                  placeholder="Enter terminal admin password"
                  value={config.password}
                  onChange={updateField}
                />
              </FormField>

              <FormField
                label="Custom Bridge URL (optional)"
                htmlFor="hik-bridge"
                hint="Leave blank when running npm run dev"
              >
                <TextInput
                  id="hik-bridge"
                  name="bridgeUrl"
                  placeholder="http://localhost:4000"
                  value={config.bridgeUrl || ''}
                  onChange={updateField}
                />
              </FormField>
            </div>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                name="autoSync"
                checked={Boolean(config.autoSync)}
                onChange={updateField}
              />
              <span>
                Automatically listen for real-time punches pushed by the terminal (HTTP Listening /
                Webhook)
              </span>
            </label>

            <div className={styles.guideBox}>
              <p className={styles.guideTitle}>
                <Fingerprint size={15} />
                Quick setup guide for Hikvision DS-K1T320EFWX
              </p>
              <ol className={styles.guideList}>
                <li>
                  Connect the <strong>DS-K1T320EFWX</strong> to your office Wi-Fi or Ethernet LAN and
                  find its IP address on the device screen (<em>Menu → System → Network</em>).
                </li>
                <li>
                  Enter the IP, username (<code>admin</code>), and device activation password above,
                  then click <strong>Test connection</strong>.
                </li>
                <li>
                  For instant real-time punches, open the device web page →{' '}
                  <em>Network → Advanced → Alarm Server (HTTP Listening)</em> and set the URL to{' '}
                  <code>/api/hikvision/webhook</code> on your computer&apos;s LAN IP.
                </li>
              </ol>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className={styles.section}>
            <div className={styles.userToolbar}>
              <p className={styles.userHint}>
                Each GenLab employee is matched to the terminal&apos;s numeric{' '}
                <strong>Person ID (Employee No)</strong>. For example, <code>GL-001</code> defaults
                to Person ID <code>1</code>.
              </p>
              <div className={styles.userActions}>
                <Button variant="soft" size="sm" onClick={handleFetchDeviceUsers} disabled={busy}>
                  Read terminal users
                </Button>
                <Button size="sm" onClick={handlePushEmployees} disabled={busy || !employees.length}>
                  Push employees to terminal
                </Button>
              </div>
            </div>

            {deviceUsers && (
              <div className={styles.enrolledNote}>
                Terminal currently has <strong>{deviceUsers.length}</strong> enrolled user
                {deviceUsers.length === 1 ? '' : 's'}
                {deviceUsers.length > 0
                  ? `: ${deviceUsers
                      .slice(0, 6)
                      .map((u) => `#${u.employeeNo} ${u.name} (Face:${u.numOfFace} FP:${u.numOfFP})`)
                      .join(', ')}`
                  : '.'}
              </div>
            )}

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>GenLab ID</th>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Terminal Person ID</th>
                    <th aria-label="Save" />
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => {
                    const currentId =
                      editingIds[emp.id] !== undefined
                        ? editingIds[emp.id]
                        : getEmployeePersonId(emp)
                    const isDirty =
                      editingIds[emp.id] !== undefined &&
                      editingIds[emp.id].trim() !== getEmployeePersonId(emp)
                    return (
                      <tr key={emp.id}>
                        <td className={styles.mono}>{emp.code}</td>
                        <td className={styles.empName}>{emp.name}</td>
                        <td>{emp.department}</td>
                        <td>
                          <input
                            type="text"
                            className={styles.personIdInput}
                            value={currentId}
                            onChange={(e) =>
                              setEditingIds((prev) => ({ ...prev, [emp.id]: e.target.value }))
                            }
                            aria-label={`Terminal Person ID for ${emp.name}`}
                          />
                        </td>
                        <td>
                          {isDirty && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => handleSavePersonId(emp)}
                            >
                              Save
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

export default BiometricDeviceModal
