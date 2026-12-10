import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BadgeIndianRupee,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useReimbursements } from '../../hooks/useCollections.js'
import {
  createReimbursement,
  deleteReimbursement,
  updateReimbursement,
} from '../../services/db/reimbursementsService.js'
import { downloadCsv } from '../../utils/csv.js'
import { formatDate } from '../../utils/date.js'
import { dbErrorMessage } from '../../utils/dbError.js'
import { errorToast } from '../../utils/toast.js'
import Avatar from '../../components/common/Avatar/Avatar.jsx'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog/ConfirmDialog.jsx'
import DataStatus from '../../components/common/DataStatus/DataStatus.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import {
  SelectInput,
  TextareaInput,
  TextInput,
} from '../../components/common/FormField/FormField.jsx'
import { FieldRow } from '../../components/common/HorizontalForm/HorizontalForm.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import PhotoViewer from '../../components/common/PhotoViewer/PhotoViewer.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import ReimbursementDetailModal from './ReimbursementDetailModal.jsx'
import {
  emptyReimbursementForm,
  EXPENSE_CATEGORIES,
  formatFileSize,
  formatInr,
  readReceiptFile,
  REIMBURSEMENT_STATUSES,
  reimbursementStatusMeta,
  reimbursementToFormValues,
  validateReimbursementForm,
} from './reimbursementConstants.js'
import styles from './ReimbursementsPage.module.css'

const CATEGORY_FILTER_OPTIONS = [
  { value: 'all', label: 'All categories' },
  ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
]

const CATEGORY_OPTIONS = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))

function ReimbursementsPage() {
  const { user, isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { reimbursements, loading, error } = useReimbursements()

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) => String(e.email || '').trim().toLowerCase() === email)
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    return nameKey
      ? employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
      : null
  }, [employees, user?.email, user?.name])

  const defaultEmployeeId = me?.id || ''

  const [values, setValues] = useState(() => emptyReimbursementForm(defaultEmployeeId))
  const [errors, setErrors] = useState({})
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [uploadingReceipt, setUploadingReceipt] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [selectedClaimId, setSelectedClaimId] = useState(null)
  const [previewPhoto, setPreviewPhoto] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [toast, setToast] = useState('')

  const fileInputRef = useRef(null)
  const formRef = useRef(null)
  const clearToast = useCallback(() => setToast(''), [])

  // Pre-fill claimant once employee directory finishes loading (only when creating fresh)
  useEffect(() => {
    if (!editingId && defaultEmployeeId) {
      setValues((prev) => (prev.employeeId ? prev : { ...prev, employeeId: defaultEmployeeId }))
    }
  }, [defaultEmployeeId, editingId])

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  )

  const employeeOptions = useMemo(() => {
    const active = employees
      .filter((e) => e.status !== 'Inactive')
      .slice()
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
      .map((e) => ({
        value: e.id,
        label: e.name,
        sublabel: [e.code, e.department].filter(Boolean).join(' · '),
        avatar: e.photoURL || '',
        avatarName: e.name,
      }))
    return [
      {
        value: '',
        label: user?.name ? `${user.name} (Self)` : 'Current User (Self)',
        sublabel: user?.email || '',
      },
      ...active,
    ]
  }, [employees, user?.name, user?.email])

  const enrichedClaims = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    const mapped = reimbursements.map((item) => {
      const emp = item.employeeId ? employeeById.get(item.employeeId) : null
      return {
        ...item,
        employeeName: emp?.name || item.employeeName || item.submittedByName || 'Team Member',
        employeeDepartment: emp?.department || item.employeeDepartment || '',
        employeePhoto: emp?.photoURL || '',
      }
    })
    if (!isEmployeeRole) return mapped
    return mapped.filter(
      (item) =>
        (me?.id && item.employeeId === me.id) ||
        (user?.id && item.submittedByUid === user.id) ||
        (email && String(item.submittedByEmail || '').trim().toLowerCase() === email),
    )
  }, [reimbursements, employeeById, isEmployeeRole, me?.id, user?.id, user?.email])

  const selectedClaim = useMemo(
    () => (selectedClaimId ? enrichedClaims.find((c) => c.id === selectedClaimId) || null : null),
    [enrichedClaims, selectedClaimId],
  )

  const stats = useMemo(() => {
    const sumBy = (status) =>
      enrichedClaims
        .filter((c) => (status ? c.status === status : true))
        .reduce((acc, c) => acc + (Number(c.amount) || 0), 0)

    const countBy = (status) =>
      status ? enrichedClaims.filter((c) => c.status === status).length : enrichedClaims.length

    return {
      totalCount: countBy(),
      totalAmount: sumBy(),
      pendingCount: countBy('pending'),
      pendingAmount: sumBy('pending'),
      approvedCount: countBy('approved'),
      approvedAmount: sumBy('approved'),
      paidCount: countBy('paid'),
      paidAmount: sumBy('paid'),
    }
  }, [enrichedClaims])

  const filteredClaims = useMemo(() => {
    const q = query.trim().toLowerCase()
    return enrichedClaims.filter((c) => {
      if (statusFilter !== 'all' && String(c.status || 'pending') !== statusFilter) return false
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false
      if (!q) return true
      return [
        c.employeeName,
        c.submittedByName,
        c.submittedByEmail,
        c.category,
        c.purpose,
        c.description,
        c.receipt?.name,
        c.status,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [enrichedClaims, statusFilter, categoryFilter, query])

  const hasFilters = Boolean(query.trim() || statusFilter !== 'all' || categoryFilter !== 'all')

  const handleChange = (e) => {
    const { name, value } = e.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const processReceiptFile = async (file) => {
    if (!file) return
    setUploadingReceipt(true)
    setErrors((prev) => ({ ...prev, receipt: undefined }))
    try {
      const receipt = await readReceiptFile(file)
      setValues((prev) => ({ ...prev, receipt }))
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        receipt: err.message || 'Could not process the uploaded file.',
      }))
    } finally {
      setUploadingReceipt(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0]
    if (file) processReceiptFile(file)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    const file = e.dataTransfer?.files?.[0]
    if (file) processReceiptFile(file)
  }

  const handleRemoveReceipt = () => {
    setValues((prev) => ({ ...prev, receipt: null }))
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleReset = () => {
    setValues(emptyReimbursementForm(defaultEmployeeId))
    setErrors({})
    setEditingId(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleEdit = (claim) => {
    setEditingId(claim.id)
    setValues(reimbursementToFormValues(claim))
    setErrors({})
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving || uploadingReceipt) return

    const nextErrors = validateReimbursementForm(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const selectedEmp = isEmployeeRole
      ? me
      : values.employeeId
        ? employeeById.get(values.employeeId)
        : null
    const payload = {
      employeeId: selectedEmp?.id || '',
      employeeName: selectedEmp?.name || user?.name || user?.email || 'Team Member',
      employeeDepartment: selectedEmp?.department || '',
      submittedByUid: user?.id || '',
      submittedByName: user?.name || '',
      submittedByEmail: user?.email || '',
      expenseDate: values.expenseDate,
      category: values.category,
      amount: Number(Number(values.amount).toFixed(2)),
      receipt: values.receipt,
      purpose: values.purpose.trim(),
      description: values.description.trim(),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateReimbursement(editingId, payload)
        setToast(`Reimbursement claim (${formatInr(payload.amount)}) updated.`)
      } else {
        await createReimbursement(payload)
        setToast(`Reimbursement claim (${formatInr(payload.amount)}) submitted.`)
      }
      handleReset()
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (claim, nextStatus) => {
    setBusyId(claim.id)
    try {
      await updateReimbursement(claim.id, { status: nextStatus })
      const label = reimbursementStatusMeta(nextStatus).label
      setToast(`Marked ${claim.category} (${formatInr(claim.amount)}) as ${label}.`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setPendingDelete(null)
    try {
      await deleteReimbursement(target.id)
      if (editingId === target.id) handleReset()
      if (selectedClaimId === target.id) setSelectedClaimId(null)
      setToast(`Removed reimbursement claim (${formatInr(target.amount)}).`)
    } catch (err) {
      setToast(errorToast(dbErrorMessage(err)))
    }
  }

  const handleExportCsv = () => {
    if (!filteredClaims.length) {
      setToast('No reimbursement records to export.')
      return
    }
    downloadCsv(
      'reimbursements.csv',
      [
        'Expense Date',
        'Claimant',
        'Category',
        'Amount (INR)',
        'Status',
        'Requirement / Purpose',
        'Additional Description',
        'Receipt File',
      ],
      filteredClaims.map((c) => [
        c.expenseDate || '',
        c.employeeName || c.submittedByName || '',
        c.category || '',
        c.amount ?? '',
        reimbursementStatusMeta(c.status).label,
        c.purpose || '',
        c.description || '',
        c.receipt?.name || '',
      ]),
    )
    setToast(`Exported ${filteredClaims.length} reimbursement claim(s).`)
  }

  const currentReceipt = values.receipt
  const currentReceiptIsImage = Boolean(
    currentReceipt?.type?.startsWith('image/') ||
    /\.(jpe?g|png)$/i.test(currentReceipt?.name || ''),
  )

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search claimant, category, purpose…"
          label="Search reimbursements"
          width={240}
        />
      </TopbarActions>

      <PageHeader
        title="Reimbursements"
        subtitle={
          isEmployeeRole
            ? 'Submit your work-related expense claims with invoices and track reimbursement status.'
            : 'Submit work-related expense claims with invoices and track finance approvals.'
        }
        actions={
          <Button variant="surface" size="sm" icon={Download} onClick={handleExportCsv}>
            Export CSV
          </Button>
        }
      />

      {/* Stats Strip */}
      <section className={styles.statsGrid} aria-label="Reimbursement summary">
        <div className={styles.statCard}>
          <span className={styles.statIcon} aria-hidden="true">
            <Receipt size={18} />
          </span>
          <div>
            <p className={styles.statValue}>{formatInr(stats.totalAmount)}</p>
            <p className={styles.statLabel}>
              Total Claims ({stats.totalCount})
            </p>
          </div>
        </div>

        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconWarning}`} aria-hidden="true">
            <Clock size={18} />
          </span>
          <div>
            <p className={styles.statValue}>{formatInr(stats.pendingAmount)}</p>
            <p className={styles.statLabel}>
              Pending Review ({stats.pendingCount})
            </p>
          </div>
        </div>

        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconInfo}`} aria-hidden="true">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <p className={styles.statValue}>{formatInr(stats.approvedAmount)}</p>
            <p className={styles.statLabel}>
              Approved ({stats.approvedCount})
            </p>
          </div>
        </div>

        <div className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconSuccess}`} aria-hidden="true">
            <Wallet size={18} />
          </span>
          <div>
            <p className={styles.statValue}>{formatInr(stats.paidAmount)}</p>
            <p className={styles.statLabel}>
              Paid Out ({stats.paidCount})
            </p>
          </div>
        </div>
      </section>

      {/* Submit Reimbursement Form */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className={styles.formCard}
        aria-labelledby="reimbursement-form-title"
      >
        <div className={styles.cardHeader}>
          <div>
            <h2 id="reimbursement-form-title" className={styles.cardTitle}>
              {editingId ? 'Edit Reimbursement' : 'Submit Reimbursement'}
            </h2>
            <p className={styles.cardSubtitle}>Submit your work-related expense claim.</p>
          </div>
          {editingId && <Badge tone="info">Editing claim</Badge>}
        </div>

        <div className={styles.rowsStack}>
          {!isEmployeeRole && (
            <FieldRow
              label="Claimant"
              htmlFor="reimb-employee"
              info="Select the employee claiming this expense, or leave as Self."
              infoVariant="help"
            >
              <SelectInput
                id="reimb-employee"
                name="employeeId"
                searchable
                searchPlaceholder="Search employee…"
                value={values.employeeId}
                onChange={handleChange}
                options={employeeOptions}
                placeholder="Select claimant"
              />
            </FieldRow>
          )}

          <FieldRow
            label="Expense Date"
            htmlFor="reimb-date"
            required
            error={errors.expenseDate}
            errorId="reimb-date-error"
          >
            <TextInput
              id="reimb-date"
              name="expenseDate"
              type="date"
              value={values.expenseDate}
              onChange={handleChange}
              invalid={Boolean(errors.expenseDate)}
              aria-describedby={errors.expenseDate ? 'reimb-date-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Expense Category"
            htmlFor="reimb-category"
            required
            error={errors.category}
            errorId="reimb-category-error"
          >
            <SelectInput
              id="reimb-category"
              name="category"
              searchable
              searchPlaceholder="Search category…"
              value={values.category}
              onChange={handleChange}
              options={CATEGORY_OPTIONS}
              placeholder="Select category"
              invalid={Boolean(errors.category)}
              aria-describedby={errors.category ? 'reimb-category-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Amount (₹)"
            htmlFor="reimb-amount"
            required
            error={errors.amount}
            errorId="reimb-amount-error"
          >
            <div className={styles.amountWrap}>
              <span className={styles.currencyPrefix} aria-hidden="true">
                ₹
              </span>
              <TextInput
                id="reimb-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="0.01"
                placeholder="1200"
                value={values.amount}
                onChange={handleChange}
                invalid={Boolean(errors.amount)}
                className={styles.amountInput}
                aria-describedby={errors.amount ? 'reimb-amount-error' : undefined}
              />
            </div>
          </FieldRow>

          <FieldRow
            label="Invoice / Receipt"
            htmlFor="reimb-receipt"
            required
            error={errors.receipt}
            errorId="reimb-receipt-error"
          >
            <input
              ref={fileInputRef}
              id="reimb-receipt"
              type="file"
              accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
              hidden
              onChange={handleFileInputChange}
            />

            {!currentReceipt ? (
              <div
                role="button"
                tabIndex={0}
                className={`${styles.dropzone} ${dragActive ? styles.dropzoneActive : ''} ${errors.receipt ? styles.dropzoneInvalid : ''
                  }`}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragEnter={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                }}
                onDrop={handleDrop}
                aria-describedby={errors.receipt ? 'reimb-receipt-error' : undefined}
              >
                <span className={styles.dropzoneIcon} aria-hidden="true">
                  <UploadCloud size={22} />
                </span>
                <p className={styles.dropzoneTitle}>
                  {uploadingReceipt ? 'Processing file…' : 'Upload invoice or receipt'}
                </p>
                <p className={styles.dropzoneHint}>PDF, JPG or PNG (drag &amp; drop or click to browse)</p>
              </div>
            ) : (
              <div className={styles.uploadedCard}>
                <div className={styles.uploadedLeft}>
                  {currentReceiptIsImage ? (
                    <button
                      type="button"
                      className={styles.thumbBtn}
                      onClick={() =>
                        setPreviewPhoto({
                          src: currentReceipt.dataUrl,
                          name: currentReceipt.name,
                        })
                      }
                      aria-label={`Preview ${currentReceipt.name}`}
                    >
                      <img
                        src={currentReceipt.dataUrl}
                        alt={currentReceipt.name}
                        className={styles.thumbImg}
                      />
                    </button>
                  ) : (
                    <span className={styles.pdfThumb} aria-hidden="true">
                      <FileText size={20} />
                    </span>
                  )}
                  <div className={styles.uploadedMeta}>
                    <p className={styles.uploadedName}>{currentReceipt.name}</p>
                    <p className={styles.muted}>
                      {currentReceiptIsImage ? 'Image receipt' : 'PDF document'}
                      {currentReceipt.size ? ` · ${formatFileSize(currentReceipt.size)}` : ''}
                    </p>
                  </div>
                </div>

                <div className={styles.uploadedActions}>
                  {currentReceiptIsImage ? (
                    <Button
                      variant="soft"
                      size="sm"
                      icon={Eye}
                      onClick={() =>
                        setPreviewPhoto({
                          src: currentReceipt.dataUrl,
                          name: currentReceipt.name,
                        })
                      }
                    >
                      Preview
                    </Button>
                  ) : (
                    <a
                      href={currentReceipt.dataUrl}
                      download={currentReceipt.name || 'receipt.pdf'}
                      className={styles.previewLinkBtn}
                    >
                      <Download size={14} aria-hidden="true" />
                      Download
                    </a>
                  )}
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace
                  </Button>
                  <IconButton
                    icon={Trash2}
                    label="Remove uploaded receipt"
                    variant="ghost"
                    size={15}
                    className={styles.deleteBtn}
                    onClick={handleRemoveReceipt}
                  />
                </div>
              </div>
            )}
          </FieldRow>

          <FieldRow
            label="Requirement / Purpose"
            htmlFor="reimb-purpose"
            required
            error={errors.purpose}
            errorId="reimb-purpose-error"
          >
            <TextareaInput
              id="reimb-purpose"
              name="purpose"
              rows={3}
              placeholder="Why is this reimbursement required?"
              value={values.purpose}
              onChange={handleChange}
              invalid={Boolean(errors.purpose)}
              aria-describedby={errors.purpose ? 'reimb-purpose-error' : undefined}
            />
          </FieldRow>

          <FieldRow
            label="Additional Description"
            htmlFor="reimb-description"
          >
            <TextareaInput
              id="reimb-description"
              name="description"
              rows={3}
              placeholder="Enter additional details (optional)"
              value={values.description}
              onChange={handleChange}
            />
          </FieldRow>
        </div>

        <footer className={styles.formFooter}>
          <Button variant="soft" icon={RotateCcw} onClick={handleReset} disabled={saving}>
            {editingId ? 'Cancel edit' : 'Reset'}
          </Button>
          <Button type="submit" icon={Plus} disabled={saving || uploadingReceipt}>
            {saving
              ? 'Submitting…'
              : editingId
                ? 'Update Reimbursement'
                : 'Submit Reimbursement'}
          </Button>
        </footer>
      </form>

      {/* Reimbursement Claims List */}
      <section className={styles.listCard} aria-labelledby="reimbursements-table-caption">
        <div className={styles.listToolbar}>
          <div className={styles.listTitleRow}>
            <h2 id="reimbursements-table-caption" className={styles.cardTitle}>
              {isEmployeeRole ? 'My Reimbursement Claims' : 'Reimbursement Claims'}
            </h2>
            <Badge tone="neutral">{filteredClaims.length}</Badge>
          </div>

          <div className={styles.toolbarFilters}>
            <div className={styles.statusPills} role="group" aria-label="Filter by status">
              <button
                type="button"
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
                className={`${styles.filterPill} ${statusFilter === 'all' ? styles.filterPillActive : ''
                  }`}
              >
                All
              </button>
              {REIMBURSEMENT_STATUSES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={statusFilter === s.value}
                  onClick={() => setStatusFilter(s.value)}
                  className={`${styles.filterPill} ${statusFilter === s.value ? styles.filterPillActive : ''
                    }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <SelectInput
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={CATEGORY_FILTER_OPTIONS}
              className={styles.categoryFilter}
            />
          </div>
        </div>

        <DataStatus loading={loading} error={error} rows={4} label="Loading reimbursement claims" />

        {!loading && !error && filteredClaims.length === 0 && (
          <EmptyState
            icon={Receipt}
            title={hasFilters ? 'No matching claims' : 'No reimbursement claims yet'}
            description={
              hasFilters
                ? 'Try clearing your search or filters.'
                : 'Submit your first expense claim using the form above.'
            }
            action={
              hasFilters && (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery('')
                    setStatusFilter('all')
                    setCategoryFilter('all')
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        )}

        {!loading && !error && filteredClaims.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="reimbursements-table-caption"
            className={styles.tableWrap}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  {!isEmployeeRole && <th scope="col">Claimant</th>}
                  <th scope="col">Expense Date</th>
                  <th scope="col">Category</th>
                  <th scope="col">Requirement / Purpose</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Receipt</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={styles.actionsHeader}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredClaims.map((claim) => {
                  const statusInfo = reimbursementStatusMeta(claim.status)
                  const isBusy = busyId === claim.id
                  const canModify = !isEmployeeRole || String(claim.status || 'pending') === 'pending'
                  const isPdf =
                    claim.receipt?.type === 'application/pdf' ||
                    /\.pdf$/i.test(claim.receipt?.name || '')

                  return (
                    <tr
                      key={claim.id}
                      className={styles.row}
                      onClick={() => setSelectedClaimId(claim.id)}
                    >
                      {!isEmployeeRole && (
                        <th scope="row" className={styles.claimantCell}>
                          <div className={styles.claimantWrap}>
                            <Avatar
                              name={claim.employeeName}
                              src={claim.employeePhoto}
                              size="sm"
                              viewable={false}
                            />
                            <div className={styles.claimantText}>
                              <p className={styles.claimantName}>{claim.employeeName}</p>
                              {claim.employeeDepartment && (
                                <p className={styles.muted}>{claim.employeeDepartment}</p>
                              )}
                            </div>
                          </div>
                        </th>
                      )}

                      <td className={styles.dateCell}>
                        {claim.expenseDate ? formatDate(claim.expenseDate) : '—'}
                      </td>

                      <td>
                        <Badge tone="neutral">{claim.category || 'Expense'}</Badge>
                      </td>

                      <td className={styles.purposeCell}>
                        <p className={styles.purposeText}>{claim.purpose || '—'}</p>
                        {claim.description && (
                          <p className={styles.descText}>{claim.description}</p>
                        )}
                      </td>

                      <td className={styles.amountCell}>{formatInr(claim.amount)}</td>

                      <td onClick={(e) => e.stopPropagation()}>
                        {claim.receipt?.dataUrl ? (
                          <button
                            type="button"
                            className={styles.receiptChip}
                            onClick={() => setSelectedClaimId(claim.id)}
                            title={claim.receipt.name}
                          >
                            {isPdf ? (
                              <FileText size={13} aria-hidden="true" />
                            ) : (
                              <Eye size={13} aria-hidden="true" />
                            )}
                            <span>{claim.receipt.name || 'Receipt'}</span>
                          </button>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>

                      <td>
                        <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                      </td>

                      <td onClick={(e) => e.stopPropagation()}>
                        <div className={styles.rowActions}>
                          {!isEmployeeRole && claim.status === 'pending' && (
                            <>
                              <IconButton
                                icon={Check}
                                label={`Approve ${claim.category} claim`}
                                variant="ghost"
                                size={15}
                                className={styles.approveBtn}
                                disabled={isBusy}
                                onClick={() => handleStatusChange(claim, 'approved')}
                              />
                              <IconButton
                                icon={X}
                                label={`Reject ${claim.category} claim`}
                                variant="ghost"
                                size={15}
                                className={styles.deleteBtn}
                                disabled={isBusy}
                                onClick={() => handleStatusChange(claim, 'rejected')}
                              />
                            </>
                          )}
                          {!isEmployeeRole && claim.status === 'approved' && (
                            <IconButton
                              icon={BadgeIndianRupee}
                              label={`Mark ${claim.category} claim as paid`}
                              variant="ghost"
                              size={15}
                              className={styles.approveBtn}
                              disabled={isBusy}
                              onClick={() => handleStatusChange(claim, 'paid')}
                            />
                          )}
                          <IconButton
                            icon={Eye}
                            label={`View ${claim.category} claim`}
                            variant="ghost"
                            size={15}
                            onClick={() => setSelectedClaimId(claim.id)}
                          />
                          {canModify && (
                            <>
                              <IconButton
                                icon={Pencil}
                                label={`Edit ${claim.category} claim`}
                                variant="ghost"
                                size={15}
                                onClick={() => handleEdit(claim)}
                              />
                              <IconButton
                                icon={Trash2}
                                label={`Delete ${claim.category} claim`}
                                variant="ghost"
                                size={15}
                                className={styles.deleteBtn}
                                onClick={() => setPendingDelete(claim)}
                              />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ReimbursementDetailModal
        claim={selectedClaim}
        busyId={busyId}
        canManageStatus={!isEmployeeRole}
        canEdit={
          Boolean(selectedClaim) &&
          (!isEmployeeRole || String(selectedClaim.status || 'pending') === 'pending')
        }
        onClose={() => setSelectedClaimId(null)}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
      />

      {previewPhoto && (
        <PhotoViewer
          src={previewPhoto.src}
          name={previewPhoto.name}
          onClose={() => setPreviewPhoto(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete reimbursement claim"
        message={`Remove ${pendingDelete?.category || 'this'} claim (${formatInr(pendingDelete?.amount)})?`}
        confirmLabel="Delete"
        variant="danger"
        icon={Trash2}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default ReimbursementsPage
