import { useEffect, useId, useRef } from 'react'
import { CalendarDays, Mail, Pencil, Phone, Users, X } from 'lucide-react'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import OrganizationBadge from '../../components/common/OrganizationBadge/OrganizationBadge.jsx'
import { formatContactDate, formatYearMonth, leadStatusMeta } from './leadsConstants.js'
import styles from './LeadsPage.module.css'

function LeadDetailDialog({
  lead,
  organizationName,
  organizations = [],
  includeDealFields = false,
  includeServiceField = false,
  singularLabel = 'lead',
  onClose,
  onEdit,
}) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (lead && !dialog.open) {
      dialog.showModal()
    } else if (!lead && dialog.open) {
      dialog.close()
    }
    return undefined
  }, [lead])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return undefined

    const outside = (e) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    let pressedOutside = false
    const onPointerDown = (e) => {
      pressedOutside = outside(e)
    }
    const onPointerUp = (e) => {
      if (pressedOutside && outside(e)) dialog.close()
    }
    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [])

  const statusMeta = leadStatusMeta(lead?.status)
  const contacts = Array.isArray(lead?.contacts) && lead.contacts.length
    ? lead.contacts
    : lead?.primaryContact
      ? [lead.primaryContact]
      : []

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={() => onClose?.()}
      className={styles.detailDialog}
    >
      {lead && (
        <div className={styles.dialogShell}>
          <header className={styles.dialogHead}>
            <div className={styles.dialogTitleWrap}>
              <h1 id={titleId} className={styles.dialogTitle}>
                {lead.companyName || lead.clientName || `${singularLabel} details`}
              </h1>
              <div className={styles.dialogBadges}>
                {includeDealFields && <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>}
                {includeServiceField && lead.service && <Badge tone="info">{lead.service}</Badge>}
                <OrganizationBadge
                  organizationId={lead.organizationId}
                  organizationName={organizationName}
                  organizations={organizations}
                />
                {includeDealFields && (lead.contactDate || lead.monthOfContact) && (
                  <Badge tone="neutral">
                    <CalendarDays size={12} aria-hidden="true" />
                    {formatContactDate(lead.contactDate) ||
                      formatYearMonth(lead.monthOfContact) ||
                      lead.monthOfContact}
                  </Badge>
                )}
              </div>
            </div>
            <IconButton
              icon={X}
              label={`Close ${singularLabel} details`}
              onClick={() => dialogRef.current?.close()}
            />
          </header>

          <div className={styles.dialogBody}>
            <section className={styles.detailSummary}>
              <div>
                <span className={styles.detailMetaLabel}>Organization</span>
                <p className={styles.detailMetaValue}>{organizationName || 'Unassigned'}</p>
              </div>
              <div>
                <span className={styles.detailMetaLabel}>
                  {includeDealFields ? 'Company Name' : 'Client Name'}
                </span>
                <p className={styles.detailMetaValue}>{lead.companyName || lead.clientName || '—'}</p>
              </div>
              {includeServiceField && (
                <div>
                  <span className={styles.detailMetaLabel}>Service</span>
                  <p className={styles.detailMetaValue}>{lead.service || '—'}</p>
                </div>
              )}
              {includeDealFields && (
                <>
                  <div>
                    <span className={styles.detailMetaLabel}>Month of Contact</span>
                    <p className={styles.detailMetaValue}>
                      {formatYearMonth(lead.monthOfContact) || lead.monthOfContact || '—'}
                    </p>
                  </div>
                  <div>
                    <span className={styles.detailMetaLabel}>Date of Contact</span>
                    <p className={styles.detailMetaValue}>
                      {formatContactDate(lead.contactDate) || '—'}
                    </p>
                  </div>
                  <div>
                    <span className={styles.detailMetaLabel}>Status</span>
                    <p className={styles.detailMetaValue}>{statusMeta.label}</p>
                  </div>
                </>
              )}
            </section>

            <section className={styles.detailBlock}>
              <h2 className={styles.detailHeading}>
                <Users size={14} aria-hidden="true" /> Contacts ({contacts.length})
              </h2>
              {contacts.length === 0 ? (
                <p className={styles.muted}>No contact info saved.</p>
              ) : (
                <ul className={styles.dialogContactList}>
                  {contacts.map((c, idx) => {
                    const roleMeta = [c.designation, c.department].filter(Boolean).join(' · ')
                    return (
                      <li key={c.id || idx} className={styles.dialogContactItem}>
                        <div className={styles.dialogContactHead}>
                          <strong>{c.name || `Contact ${idx + 1}`}</strong>
                          {idx === 0 && <Badge tone="primary">Primary</Badge>}
                        </div>
                        {roleMeta && <p className={styles.muted}>{roleMeta}</p>}
                        <div className={styles.dialogContactLinks}>
                          {c.contactNumber && (
                            <span className={styles.inlineMeta}>
                              <Phone size={12} aria-hidden="true" />
                              {c.contactNumber}
                            </span>
                          )}
                          {c.email && (
                            <a href={`mailto:${c.email}`} className={styles.inlineLink}>
                              <Mail size={12} aria-hidden="true" />
                              {c.email}
                            </a>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          <footer className={styles.dialogFooter}>
            <Button variant="soft" onClick={() => dialogRef.current?.close()}>
              Close
            </Button>
            <Button
              icon={Pencil}
              onClick={() => {
                dialogRef.current?.close()
                onEdit?.(lead)
              }}
            >
              Edit {singularLabel}
            </Button>
          </footer>
        </div>
      )}
    </dialog>
  )
}

export default LeadDetailDialog
