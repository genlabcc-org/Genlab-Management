import { useEffect, useId, useRef } from 'react'
import { Mail, MapPin, Pencil, Phone, ShieldCheck, Users, X } from 'lucide-react'
import Badge from '../../components/common/Badge/Badge.jsx'
import Button from '../../components/common/Button/Button.jsx'
import IconButton from '../../components/common/IconButton/IconButton.jsx'
import OrganizationBadge from '../../components/common/OrganizationBadge/OrganizationBadge.jsx'
import { customerTypeMeta } from '../Onboarding/customerOnboardingConstants.js'
import styles from './ClientsPage.module.css'

function formatAddress(addr) {
  if (!addr) return ''
  const parts = [
    addr.attention ? `Attn: ${addr.attention}` : '',
    addr.street1,
    addr.street2,
    [addr.city, addr.state, addr.pinCode].filter(Boolean).join(', '),
    addr.country,
  ].filter(Boolean)
  return parts.join('\n')
}

function ClientDetailDialog({
  client,
  organizationName,
  organizations = [],
  projects = [],
  catalogItems = [],
  onClose,
  onEdit,
}) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (client && !dialog.open) {
      dialog.showModal()
    } else if (!client && dialog.open) {
      dialog.close()
    }
    return undefined
  }, [client])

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

  const displayName = client?.displayName || client?.clientName || client?.company || 'Customer'
  const primaryContact = client?.primaryContact
    ? [client.primaryContact.salutation, client.primaryContact.firstName, client.primaryContact.lastName]
        .filter(Boolean)
        .join(' ')
    : client?.name || ''
  const workPhone = client?.workPhone?.number
    ? `${client.workPhone.code || '+91'} ${client.workPhone.number}`
    : client?.phone || ''
  const mobilePhone = client?.mobile?.number
    ? `${client.mobile.code || '+91'} ${client.mobile.number}`
    : ''
  const billingText = formatAddress(client?.billingAddress)
  const shippingText = formatAddress(client?.shippingAddress)
  const contactPersons = Array.isArray(client?.contactPersons) ? client.contactPersons : []
  const typeMeta = customerTypeMeta(client?.customerType)

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={() => onClose?.()}
      className={styles.detailDialog}
    >
      {client && (
        <div className={styles.dialogShell}>
          <header className={styles.dialogHead}>
            <div className={styles.dialogTitleWrap}>
              <h1 id={titleId} className={styles.dialogTitle}>
                {displayName}
              </h1>
              <div className={styles.dialogBadges}>
                <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
                <OrganizationBadge
                  organizationId={client.organizationId}
                  organizationName={organizationName}
                  organizations={organizations}
                />
              </div>
            </div>
            <IconButton icon={X} label="Close customer details" onClick={() => dialogRef.current?.close()} />
          </header>

          <div className={styles.dialogBody}>
            <section className={styles.detailGrid}>
              <div className={styles.detailBlock}>
                <h2 className={styles.detailHeading}>Account &amp; Contact</h2>
                <dl className={styles.detailList}>
                  <div>
                    <dt>Company Name</dt>
                    <dd>{client.companyName || client.company || '—'}</dd>
                  </div>
                  <div>
                    <dt>Primary Contact</dt>
                    <dd>{primaryContact || '—'}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>
                      {client.email ? (
                        <a href={`mailto:${client.email}`} className={styles.inlineLink}>
                          <Mail size={13} aria-hidden="true" />
                          {client.email}
                        </a>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Work Phone</dt>
                    <dd>
                      {workPhone ? (
                        <span className={styles.inlineMeta}>
                          <Phone size={13} aria-hidden="true" />
                          {workPhone}
                        </span>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Mobile</dt>
                    <dd>{mobilePhone || '—'}</dd>
                  </div>
                </dl>
              </div>

              <div className={styles.detailBlock}>
                <h2 className={styles.detailHeading}>Billing &amp; Preferences</h2>
                <dl className={styles.detailList}>
                  <div>
                    <dt>Organization</dt>
                    <dd>{organizationName || 'Unassigned'}</dd>
                  </div>
                  <div>
                    <dt>Currency</dt>
                    <dd>{client.currency || 'INR'}</dd>
                  </div>
                  <div>
                    <dt>Language</dt>
                    <dd>{client.language || 'English'}</dd>
                  </div>
                  <div>
                    <dt>PAN</dt>
                    <dd>{client.otherDetails?.pan || '—'}</dd>
                  </div>
                  <div>
                    <dt>Payment Terms</dt>
                    <dd>{client.otherDetails?.paymentTerms || 'Due on Receipt'}</dd>
                  </div>
                  <div>
                    <dt>Portal Access</dt>
                    <dd>
                      <span className={styles.inlineMeta}>
                        <ShieldCheck size={13} aria-hidden="true" />
                        {client.otherDetails?.enablePortal ? 'Enabled' : 'Disabled'}
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {(billingText || shippingText) && (
              <section className={styles.detailGrid}>
                <div className={styles.detailBlock}>
                  <h2 className={styles.detailHeading}>
                    <MapPin size={14} aria-hidden="true" /> Billing Address
                  </h2>
                  <p className={styles.addressText}>{billingText || 'Not provided'}</p>
                  {client.billingAddress?.phone && (
                    <p className={styles.addressPhone}>Phone: {client.billingAddress.phone}</p>
                  )}
                </div>

                <div className={styles.detailBlock}>
                  <h2 className={styles.detailHeading}>
                    <MapPin size={14} aria-hidden="true" /> Shipping Address
                  </h2>
                  <p className={styles.addressText}>{shippingText || 'Not provided'}</p>
                  {client.shippingAddress?.phone && (
                    <p className={styles.addressPhone}>Phone: {client.shippingAddress.phone}</p>
                  )}
                </div>
              </section>
            )}

            {contactPersons.length > 0 && (
              <section className={styles.detailBlock}>
                <h2 className={styles.detailHeading}>
                  <Users size={14} aria-hidden="true" /> Contact Persons ({contactPersons.length})
                </h2>
                <ul className={styles.subList}>
                  {contactPersons.map((cp, idx) => {
                    const cpName = [cp.salutation, cp.name || cp.firstName, cp.lastName]
                      .filter(Boolean)
                      .join(' ')
                    const roleMeta = [cp.designation, cp.department].filter(Boolean).join(' · ')
                    const reachMeta = [cp.mobile || cp.workPhone, cp.email].filter(Boolean).join(' · ')
                    return (
                      <li key={cp.id || idx} className={styles.subListItem}>
                        <div>
                          <strong>{cpName || `Contact ${idx + 1}`}</strong>
                          {roleMeta && <p className={styles.subListMeta}>{roleMeta}</p>}
                        </div>
                        <span className={styles.subListMeta}>
                          {reachMeta || 'No contact info'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            {projects.length > 0 && (
              <section className={styles.detailBlock}>
                <h2 className={styles.detailHeading}>Linked Projects ({projects.length})</h2>
                <ul className={styles.subList}>
                  {projects.map((proj) => (
                    <li key={proj.id} className={styles.subListItem}>
                      <strong>{proj.name}</strong>
                      <Badge tone="neutral">{proj.status || 'Planning'}</Badge>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {catalogItems.length > 0 && (
              <section className={styles.detailBlock}>
                <h2 className={styles.detailHeading}>
                  Linked Catalog Services ({catalogItems.length})
                </h2>
                <ul className={styles.subList}>
                  {catalogItems.map((item) => {
                    const details = [
                      item.quantity != null && item.unit
                        ? `${item.quantity} ${item.unit}`
                        : item.unit || (item.quantity != null ? `Qty ${item.quantity}` : ''),
                      item.sellingPrice != null
                        ? `INR ${Number(item.sellingPrice).toLocaleString('en-IN')}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <li key={item.id} className={styles.subListItem}>
                        <div>
                          <strong>{item.service || item.name}</strong>
                          {details && <p className={styles.subListMeta}>{details}</p>}
                        </div>
                        <Badge tone="info">Service</Badge>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>

          <footer className={styles.dialogFooter}>
            <Button variant="soft" onClick={() => dialogRef.current?.close()}>
              Close
            </Button>
            <Button
              icon={Pencil}
              onClick={() => {
                dialogRef.current?.close()
                onEdit?.(client)
              }}
            >
              Edit customer
            </Button>
          </footer>
        </div>
      )}
    </dialog>
  )
}

export default ClientDetailDialog
