import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw, UserCheck, UserMinus } from 'lucide-react'
import { useEmployees } from '../../../context/EmployeesContext.jsx'
import {
  canReachDevice,
  deleteEmployeeFromHikvision,
  loadDeviceConfig,
} from '../../../services/hikvisionService.js'
import { formatDate, toISODate } from '../../../utils/date.js'
import { dbErrorMessage } from '../../../utils/dbError.js'
import { errorToast } from '../../../utils/toast.js'
import Avatar from '../../common/Avatar/Avatar.jsx'
import Badge from '../../common/Badge/Badge.jsx'
import Button from '../../common/Button/Button.jsx'
import ConfirmDialog from '../../common/ConfirmDialog/ConfirmDialog.jsx'
import EmptyState from '../../common/EmptyState/EmptyState.jsx'
import {
  FormField,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../common/FormField/FormField.jsx'
import styles from './EmployeeOffboardingPanel.module.css'

const EXIT_TYPES = [
  'Resignation',
  'Termination',
  'Contract ended',
  'Absconded',
  'Other',
]

const defaultChecklist = () => ({
  removeFromDevice: true,
  revokePortalAccess: true,
  assetsReturned: false,
  finalSettlement: false,
})

function EmployeeOffboardingPanel({ initialEmployeeId = '', onNotify }) {
  const { employees, updateEmployee } = useEmployees()
  const today = toISODate()

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'Inactive'),
    [employees],
  )
  const offboardedEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'Inactive')
        .sort((a, b) =>
          String(b.lastWorkingDay || b.offboardedAt || '').localeCompare(
            String(a.lastWorkingDay || a.offboardedAt || ''),
          ),
        ),
    [employees],
  )

  const [employeeId, setEmployeeId] = useState(initialEmployeeId)
  const [lastWorkingDay, setLastWorkingDay] = useState(today)
  const [noticePeriodFrom, setNoticePeriodFrom] = useState('')
  const [noticePeriodTo, setNoticePeriodTo] = useState('')
  const [exitType, setExitType] = useState('Resignation')
  const [exitNotes, setExitNotes] = useState('')
  const [checklist, setChecklist] = useState(defaultChecklist)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmState, setConfirmState] = useState(null)

  const noticeDays = useMemo(() => {
    if (!noticePeriodFrom || !noticePeriodTo || noticePeriodTo < noticePeriodFrom) return 0
    const start = new Date(`${noticePeriodFrom}T00:00:00`)
    const end = new Date(`${noticePeriodTo}T00:00:00`)
    return Math.round((end - start) / 86_400_000) + 1
  }, [noticePeriodFrom, noticePeriodTo])

  const resolvedEmployeeId = useMemo(() => {
    if (employeeId && activeEmployees.some((e) => e.id === employeeId)) return employeeId
    if (initialEmployeeId && activeEmployees.some((e) => e.id === initialEmployeeId)) {
      return initialEmployeeId
    }
    return ''
  }, [employeeId, initialEmployeeId, activeEmployees])

  const selectedEmployee = useMemo(
    () => activeEmployees.find((e) => e.id === resolvedEmployeeId) || null,
    [activeEmployees, resolvedEmployeeId],
  )

  const employeeOptions = useMemo(
    () =>
      activeEmployees.map((emp) => ({
        value: emp.id,
        label: emp.name,
        sublabel: [emp.code, emp.department].filter(Boolean).join(' · '),
        avatar: emp.photoURL || '',
        avatarName: emp.name,
      })),
    [activeEmployees],
  )

  const toggleCheck = (key) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!selectedEmployee) {
      setError('Select an active employee to offboard.')
      return
    }
    if (!lastWorkingDay) {
      setError('Select the last working day.')
      return
    }
    if (noticePeriodFrom && noticePeriodTo && noticePeriodTo < noticePeriodFrom) {
      setError('Notice period "To" date cannot be before "From" date.')
      return
    }
    setError('')
    const noticeSummary =
      noticePeriodFrom && noticePeriodTo
        ? ` Notice period: ${formatDate(noticePeriodFrom)} – ${formatDate(noticePeriodTo)}.`
        : noticePeriodFrom
          ? ` Notice period from ${formatDate(noticePeriodFrom)}.`
          : noticePeriodTo
            ? ` Notice period until ${formatDate(noticePeriodTo)}.`
            : ''
    setConfirmState({
      title: `Offboard ${selectedEmployee.name}`,
      message: `Mark ${selectedEmployee.name} (${selectedEmployee.code}) as Ex-Employee effective ${formatDate(lastWorkingDay)}?${noticeSummary} Their past attendance, payslips, and leave records will be preserved${
        checklist.removeFromDevice ? ', and they will be removed from the biometric terminal' : ''
      }.`,
      confirmLabel: 'Confirm offboarding',
      variant: 'danger',
      icon: UserMinus,
      onConfirm: async () => {
        setSaving(true)
        try {
          let deviceRemoved = false
          if (checklist.removeFromDevice) {
            const cfg = loadDeviceConfig()
            if (canReachDevice(cfg)) {
              await deleteEmployeeFromHikvision(cfg, selectedEmployee)
                .then(() => {
                  deviceRemoved = true
                })
                .catch(() => {})
            }
          }

          await updateEmployee(selectedEmployee.id, {
            status: 'Inactive',
            lastWorkingDay,
            noticePeriodFrom: noticePeriodFrom || '',
            noticePeriodTo: noticePeriodTo || '',
            exitType,
            exitNotes: exitNotes.trim(),
            offboardingChecklist: { ...checklist },
            offboardedAt: new Date().toISOString(),
            deviceSyncPending: false,
            ...(checklist.removeFromDevice
              ? { devicePersonId: '', deviceName: '', deviceConflict: null }
              : {}),
          })

          onNotify?.(
            `${selectedEmployee.name} has been offboarded${
              deviceRemoved ? ' & removed from DS-K1T320EFWX' : ''
            }.`,
          )
          setEmployeeId('')
          setLastWorkingDay(today)
          setNoticePeriodFrom('')
          setNoticePeriodTo('')
          setExitType('Resignation')
          setExitNotes('')
          setChecklist(defaultChecklist())
        } catch (err) {
          onNotify?.(errorToast(dbErrorMessage(err)))
        } finally {
          setSaving(false)
        }
      },
    })
  }

  const handleReactivate = (emp) => {
    setConfirmState({
      title: `Reactivate ${emp.name}`,
      message: `Restore ${emp.name} (${emp.code}) to Active status? They will regain employee portal access and appear in active attendance again.`,
      confirmLabel: 'Reactivate',
      variant: 'primary',
      icon: UserCheck,
      onConfirm: async () => {
        try {
          await updateEmployee(emp.id, {
            status: 'Active',
            offboardedAt: '',
          })
          onNotify?.(`${emp.name} has been reactivated.`)
        } catch (err) {
          onNotify?.(errorToast(dbErrorMessage(err)))
        }
      },
    })
  }

  return (
    <div className={styles.grid}>
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>Offboard an employee</h2>
          <p className={styles.cardSub}>
            Preserves attendance, leave, and payslip history while revoking active access.
          </p>
        </div>

        {activeEmployees.length === 0 ? (
          <EmptyState
            icon={UserMinus}
            title="No active employees"
            description="All employees are currently inactive or none have been onboarded yet."
          />
        ) : (
          <form onSubmit={handleSubmit} className={styles.form} noValidate>
            <FormField label="Employee" htmlFor="offboard-employee" required>
              <SelectInput
                id="offboard-employee"
                value={resolvedEmployeeId}
                placeholder="Select an employee"
                onChange={(e) => {
                  setEmployeeId(e.target.value)
                  if (error) setError('')
                }}
                options={employeeOptions}
                disabled={saving}
              />
            </FormField>

            {selectedEmployee && (
              <div className={styles.selectedPreview}>
                <Avatar name={selectedEmployee.name} size="md" src={selectedEmployee.photoURL} />
                <div className={styles.selectedMeta}>
                  <p className={styles.selectedName}>{selectedEmployee.name}</p>
                  <p className={styles.selectedSub}>
                    {selectedEmployee.role || 'Team Member'} · {selectedEmployee.department || '—'} · Joined{' '}
                    {selectedEmployee.joinDate ? formatDate(selectedEmployee.joinDate) : '—'}
                  </p>
                </div>
              </div>
            )}

            <div className={styles.row}>
              <FormField label="Last working day" htmlFor="offboard-date" required>
                <TextInput
                  id="offboard-date"
                  type="date"
                  value={lastWorkingDay}
                  onChange={(e) => {
                    setLastWorkingDay(e.target.value)
                    if (error) setError('')
                  }}
                  disabled={saving}
                />
              </FormField>

              <FormField label="Exit type" htmlFor="offboard-type" required>
                <SelectInput
                  id="offboard-type"
                  value={exitType}
                  onChange={(e) => setExitType(e.target.value)}
                  options={EXIT_TYPES}
                  disabled={saving}
                />
              </FormField>
            </div>

            <div className={styles.row}>
              <FormField label="Notice period from" htmlFor="offboard-notice-from">
                <TextInput
                  id="offboard-notice-from"
                  type="date"
                  value={noticePeriodFrom}
                  onChange={(e) => {
                    setNoticePeriodFrom(e.target.value)
                    if (error) setError('')
                  }}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label="Notice period to"
                htmlFor="offboard-notice-to"
                hint={noticeDays > 0 ? `${noticeDays} ${noticeDays === 1 ? 'day' : 'days'} notice period` : undefined}
              >
                <TextInput
                  id="offboard-notice-to"
                  type="date"
                  value={noticePeriodTo}
                  onChange={(e) => {
                    setNoticePeriodTo(e.target.value)
                    if (error) setError('')
                  }}
                  disabled={saving}
                />
              </FormField>
            </div>

            <FormField label="Exit notes" htmlFor="offboard-notes" hint="Optional handover or exit remarks">
              <TextareaInput
                id="offboard-notes"
                rows={3}
                placeholder="Reason, handover status, or settlement notes…"
                value={exitNotes}
                onChange={(e) => setExitNotes(e.target.value)}
                disabled={saving}
              />
            </FormField>

            <div className={styles.checklist}>
              <p className={styles.checklistTitle}>Revocation &amp; Handover</p>
              <label className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={checklist.removeFromDevice}
                  onChange={() => toggleCheck('removeFromDevice')}
                  disabled={saving}
                />
                <span>Remove from biometric terminal (DS-K1T320EFWX)</span>
              </label>
              <label className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={checklist.revokePortalAccess}
                  onChange={() => toggleCheck('revokePortalAccess')}
                  disabled={saving}
                />
                <span>Block employee portal login</span>
              </label>
              <label className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={checklist.assetsReturned}
                  onChange={() => toggleCheck('assetsReturned')}
                  disabled={saving}
                />
                <span>Company assets &amp; ID card returned</span>
              </label>
              <label className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={checklist.finalSettlement}
                  onChange={() => toggleCheck('finalSettlement')}
                  disabled={saving}
                />
                <span>Final settlement &amp; payslip cleared</span>
              </label>
            </div>

            {error && <p className={styles.error}>{error}</p>}

            <footer className={styles.footer}>
              <Button type="submit" variant="danger" icon={UserMinus} disabled={saving}>
                {saving ? 'Offboarding…' : 'Offboard employee'}
              </Button>
            </footer>
          </form>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.headRow}>
            <h2 className={styles.cardTitle}>Offboarded employees</h2>
            <Badge tone="neutral">{offboardedEmployees.length}</Badge>
          </div>
          <p className={styles.cardSub}>
            Ex-employees retain read-only historical attendance and payslip records.
          </p>
        </div>

        {offboardedEmployees.length === 0 ? (
          <EmptyState
            icon={UserCheck}
            title="No offboarded employees"
            description="Completed employee offboardings will appear here."
          />
        ) : (
          <ul className={styles.list}>
            {offboardedEmployees.map((emp) => (
              <li key={emp.id} className={styles.listItem}>
                <Link to={`/employees/${emp.id}`} className={styles.personLink}>
                  <Avatar name={emp.name} size="sm" src={emp.photoURL} />
                  <div className={styles.personMeta}>
                    <p className={styles.personName}>
                      {emp.name} <span className={styles.personCode}>{emp.code}</span>
                    </p>
                    <p className={styles.personSub}>
                      {emp.exitType || 'Offboarded'}
                      {emp.lastWorkingDay ? ` · LWD ${formatDate(emp.lastWorkingDay)}` : ''}
                      {emp.noticePeriodFrom || emp.noticePeriodTo
                        ? ` · Notice ${[
                            emp.noticePeriodFrom ? formatDate(emp.noticePeriodFrom) : '',
                            emp.noticePeriodTo ? formatDate(emp.noticePeriodTo) : '',
                          ]
                            .filter(Boolean)
                            .join(' – ')}`
                        : ''}
                    </p>
                  </div>
                </Link>
                <Button
                  variant="soft"
                  size="sm"
                  icon={RotateCcw}
                  onClick={() => handleReactivate(emp)}
                >
                  Reactivate
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || 'Confirm'}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        variant={confirmState?.variant || 'danger'}
        icon={confirmState?.icon}
      />
    </div>
  )
}

export default EmployeeOffboardingPanel
