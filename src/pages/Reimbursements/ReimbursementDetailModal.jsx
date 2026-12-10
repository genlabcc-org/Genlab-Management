import { useEffect, useRef } from 'react'
import {
  BadgeIndianRupee,
  CalendarDays,
  Check,
  Download,
  FileText,
  Pencil,
  RotateCcw,
  Tag,
  User,
  X,
} from 'lucide-react'
import { formatDate } from '../../utils/date.js'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import {
  formatFileSize,
  formatInr,
  reimbursementStatusMeta,
} from './reimbursementConstants.js'
import styles from './ReimbursementsPage.module.css'

function ReimbursementDetailModal({
  claim,
  onClose,
  onEdit,
  onStatusChange,
  busyId,
  canManageStatus = true,
  canEdit = true,
}) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (claim) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
    return undefined
  }, [claim])

  const receipt = claim?.receipt || null
  const isPdf = receipt?.type === 'application/pdf' || /\.pdf$/i.test(receipt?.name || '')
  const statusInfo = reimbursementStatusMeta(claim?.status)
  const isBusy = Boolean(claim && busyId === claim.id)

  const handleDownloadReceipt = () => {
    if (!receipt?.dataUrl) return
    const link = document.createElement('a')
    link.href = receipt.dataUrl
    link.download = receipt.name || 'receipt'
    link.click()
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.detailDialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose?.()
      }}
      aria-labelledby="reimbursement-detail-title"
    >
      {claim && (
        <div className={styles.dialogShell}>
          <header className={styles.dialogHead}>
            <div className={styles.dialogTitleBlock}>
              <div className={styles.dialogTitleRow}>
                <h2 id="reimbursement-detail-title" className={styles.dialogTitle}>
                  {claim.category || 'Reimbursement Claim'}
                </h2>
                <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
              </div>
              <p className={styles.dialogSub}>
                {claim.employeeName || claim.submittedByName || 'Team Member'} ·{' '}
                {claim.expenseDate ? formatDate(claim.expenseDate) : 'No date'}
              </p>
            </div>
            <IconButton icon={X} label="Close details" onClick={onClose} />
          </header>

          <div className={styles.dialogBody}>
            <div className={styles.detailGrid}>
              <div className={styles.detailCard}>
                <span className={styles.detailLabel}>
                  <BadgeIndianRupee size={13} aria-hidden="true" />
                  Amount
                </span>
                <span className={styles.detailAmount}>{formatInr(claim.amount)}</span>
              </div>

              <div className={styles.detailCard}>
                <span className={styles.detailLabel}>
                  <CalendarDays size={13} aria-hidden="true" />
                  Expense Date
                </span>
                <span className={styles.detailVal}>
                  {claim.expenseDate ? formatDate(claim.expenseDate) : '—'}
                </span>
              </div>

              <div className={styles.detailCard}>
                <span className={styles.detailLabel}>
                  <Tag size={13} aria-hidden="true" />
                  Category
                </span>
                <span className={styles.detailVal}>{claim.category || '—'}</span>
              </div>

              <div className={styles.detailCard}>
                <span className={styles.detailLabel}>
                  <User size={13} aria-hidden="true" />
                  Claimant
                </span>
                <span className={styles.detailVal}>
                  {claim.employeeName || claim.submittedByName || '—'}
                </span>
              </div>
            </div>

            <div className={styles.detailSection}>
              <h3 className={styles.detailSectionTitle}>Requirement / Purpose</h3>
              <p className={styles.detailCopy}>{claim.purpose || '—'}</p>
            </div>

            {claim.description && (
              <div className={styles.detailSection}>
                <h3 className={styles.detailSectionTitle}>Additional Description</h3>
                <p className={styles.detailCopy}>{claim.description}</p>
              </div>
            )}

            <div className={styles.detailSection}>
              <div className={styles.receiptSectionHead}>
                <div>
                  <h3 className={styles.detailSectionTitle}>Invoice / Receipt</h3>
                  {receipt && (
                    <p className={styles.muted}>
                      {receipt.name}
                      {receipt.size ? ` · ${formatFileSize(receipt.size)}` : ''}
                    </p>
                  )}
                </div>
                {receipt?.dataUrl && (
                  <Button
                    variant="soft"
                    size="sm"
                    icon={Download}
                    onClick={handleDownloadReceipt}
                  >
                    Download
                  </Button>
                )}
              </div>

              {!receipt?.dataUrl ? (
                <p className={styles.muted}>No receipt attached.</p>
              ) : isPdf ? (
                <div className={styles.pdfPreviewWrap}>
                  <iframe
                    src={receipt.dataUrl}
                    title={receipt.name || 'Receipt PDF'}
                    className={styles.pdfFrame}
                  />
                  <div className={styles.pdfFallback}>
                    <FileText size={16} aria-hidden="true" />
                    <span>{receipt.name || 'Receipt PDF'}</span>
                  </div>
                </div>
              ) : (
                <div className={styles.imagePreviewWrap}>
                  <img
                    src={receipt.dataUrl}
                    alt={receipt.name || 'Uploaded receipt'}
                    className={styles.imagePreview}
                  />
                </div>
              )}
            </div>
          </div>

          <footer className={styles.dialogFoot}>
            <div className={styles.dialogStatusActions}>
              {canManageStatus && claim.status !== 'approved' && claim.status !== 'paid' && (
                <Button
                  size="sm"
                  icon={Check}
                  disabled={isBusy}
                  onClick={() => onStatusChange?.(claim, 'approved')}
                >
                  Approve
                </Button>
              )}
              {canManageStatus && claim.status !== 'paid' && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={BadgeIndianRupee}
                  disabled={isBusy}
                  onClick={() => onStatusChange?.(claim, 'paid')}
                >
                  Mark Paid
                </Button>
              )}
              {canManageStatus && claim.status !== 'rejected' && claim.status !== 'paid' && (
                <Button
                  size="sm"
                  variant="danger"
                  icon={X}
                  disabled={isBusy}
                  onClick={() => onStatusChange?.(claim, 'rejected')}
                >
                  Reject
                </Button>
              )}
              {canManageStatus && claim.status !== 'pending' && (
                <Button
                  size="sm"
                  variant="soft"
                  icon={RotateCcw}
                  disabled={isBusy}
                  onClick={() => onStatusChange?.(claim, 'pending')}
                >
                  Reset to Pending
                </Button>
              )}
            </div>

            <div className={styles.dialogMainActions}>
              {canEdit && (
                <Button
                  variant="soft"
                  size="sm"
                  icon={Pencil}
                  onClick={() => {
                    onClose?.()
                    onEdit?.(claim)
                  }}
                >
                  Edit
                </Button>
              )}
              <Button variant="soft" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </footer>
        </div>
      )}
    </dialog>
  )
}

export default ReimbursementDetailModal
