import { useRef } from 'react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { SelectInput, TextInput } from '../../components/common/FormField/FormField.jsx'
import {
  COUNTRIES,
  CUSTOMER_TABS,
  PAYMENT_TERMS,
  SALUTATIONS,
} from './customerOnboardingConstants.js'
import { FieldRow } from './CustomerFormControls.jsx'
import styles from './ClientOnboardingPage.module.css'

function AddressColumn({ prefix, title, address, onFieldChange, headerAction }) {
  const scope = prefix === 'billingAddress' ? 'billing' : 'shipping'
  const idPrefix = `cust-${scope}`

  return (
    <fieldset className={styles.addressFieldset}>
      <legend className={styles.srOnly}>{title}</legend>
      <div className={styles.addressCardHead}>
        <span className={styles.addressCardTitle}>{title}</span>
        {headerAction}
      </div>

      <div className={styles.addressGrid}>
        <div className={styles.addressRow}>
          <label htmlFor={`${idPrefix}-attention`} className={styles.subLabel}>
            Attention
          </label>
          <TextInput
            id={`${idPrefix}-attention`}
            name={`${prefix}.attention`}
            autoComplete={`${scope} name`}
            placeholder="Recipient or department"
            value={address.attention}
            onChange={(e) => onFieldChange(prefix, 'attention', e.target.value)}
          />
        </div>

        <div className={styles.addressRow}>
          <label htmlFor={`${idPrefix}-country`} className={styles.subLabel}>
            Country / Region
          </label>
          <SelectInput
            id={`${idPrefix}-country`}
            name={`${prefix}.country`}
            value={address.country}
            onChange={(e) => onFieldChange(prefix, 'country', e.target.value)}
            options={COUNTRIES}
            placeholder="Select country"
          />
        </div>

        <div className={styles.addressRow}>
          <label htmlFor={`${idPrefix}-street1`} className={styles.subLabel}>
            Address
          </label>
          <div className={styles.addressLines}>
            <TextInput
              id={`${idPrefix}-street1`}
              name={`${prefix}.street1`}
              autoComplete={`${scope} address-line1`}
              placeholder="Street 1"
              value={address.street1}
              onChange={(e) => onFieldChange(prefix, 'street1', e.target.value)}
            />
            <TextInput
              id={`${idPrefix}-street2`}
              name={`${prefix}.street2`}
              aria-label={`${title} Street 2`}
              autoComplete={`${scope} address-line2`}
              placeholder="Street 2"
              value={address.street2}
              onChange={(e) => onFieldChange(prefix, 'street2', e.target.value)}
            />
          </div>
        </div>

        <div className={styles.addressPair}>
          <div className={styles.addressRow}>
            <label htmlFor={`${idPrefix}-city`} className={styles.subLabel}>
              City
            </label>
            <TextInput
              id={`${idPrefix}-city`}
              name={`${prefix}.city`}
              autoComplete={`${scope} address-level2`}
              placeholder="City"
              value={address.city}
              onChange={(e) => onFieldChange(prefix, 'city', e.target.value)}
            />
          </div>

          <div className={styles.addressRow}>
            <label htmlFor={`${idPrefix}-state`} className={styles.subLabel}>
              State
            </label>
            <TextInput
              id={`${idPrefix}-state`}
              name={`${prefix}.state`}
              autoComplete={`${scope} address-level1`}
              placeholder="State"
              value={address.state}
              onChange={(e) => onFieldChange(prefix, 'state', e.target.value)}
            />
          </div>
        </div>

        <div className={styles.addressPair}>
          <div className={styles.addressRow}>
            <label htmlFor={`${idPrefix}-pin`} className={styles.subLabel}>
              Pin Code
            </label>
            <TextInput
              id={`${idPrefix}-pin`}
              name={`${prefix}.pinCode`}
              inputMode="numeric"
              autoComplete={`${scope} postal-code`}
              placeholder="PIN / ZIP code"
              value={address.pinCode}
              onChange={(e) => onFieldChange(prefix, 'pinCode', e.target.value)}
            />
          </div>

          <div className={styles.addressRow}>
            <label htmlFor={`${idPrefix}-phone`} className={styles.subLabel}>
              Phone
            </label>
            <TextInput
              id={`${idPrefix}-phone`}
              name={`${prefix}.phone`}
              type="tel"
              inputMode="tel"
              autoComplete={`${scope} tel`}
              placeholder="Phone number"
              value={address.phone}
              onChange={(e) => onFieldChange(prefix, 'phone', e.target.value)}
            />
          </div>
        </div>
      </div>
    </fieldset>
  )
}

function CustomerTabPanels({
  activeTab,
  onTabChange,
  values,
  errors,
  onChange,
  onAddressChange,
  onCopyBillingToShipping,
  onContactChange,
  onAddContactPerson,
  onRemoveContactPerson,
}) {
  const tabRefs = useRef([])

  const handleTabKeyDown = (event, index) => {
    const last = CUSTOMER_TABS.length - 1
    let nextIndex = null
    if (event.key === 'ArrowRight') nextIndex = index === last ? 0 : index + 1
    else if (event.key === 'ArrowLeft') nextIndex = index === 0 ? last : index - 1
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = last

    if (nextIndex !== null) {
      event.preventDefault()
      const nextTab = CUSTOMER_TABS[nextIndex]
      onTabChange(nextTab.id)
      const btn = tabRefs.current[nextIndex]
      btn?.focus()
      btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  return (
    <section className={styles.tabsSection}>
      <div role="tablist" aria-label="Additional customer details" className={styles.tabList}>
        {CUSTOMER_TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={(e) => {
                onTabChange(tab.id)
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={styles.tabBtn}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Panel 1: Other Details */}
      <div
        role="tabpanel"
        aria-labelledby="tab-other-details"
        hidden={activeTab !== 'other-details'}
      >
        <div className={styles.tabPanelBody}>
          <div className={styles.rowsStack}>
            <FieldRow
              label="PAN"
              htmlFor="cust-pan"
              info="10-character Permanent Account Number (e.g. ABCDE1234F)."
              error={errors.pan}
            >
              <TextInput
                id="cust-pan"
                name="pan"
                maxLength={10}
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="ABCDE1234F"
                value={values.pan}
                onChange={(e) =>
                  onChange({ target: { name: 'pan', value: e.target.value.toUpperCase() } })
                }
                invalid={Boolean(errors.pan)}
              />
            </FieldRow>

            <FieldRow label="Payment Terms" htmlFor="cust-paymentTerms">
              <SelectInput
                id="cust-paymentTerms"
                name="paymentTerms"
                value={values.paymentTerms}
                onChange={onChange}
                options={PAYMENT_TERMS}
              />
            </FieldRow>

            <FieldRow
              label="Enable Portal?"
              htmlFor="cust-enablePortal"
              info="Allow this customer to log in and view invoices or project updates."
            >
              <label htmlFor="cust-enablePortal" className={styles.checkboxLabel}>
                <input
                  id="cust-enablePortal"
                  name="enablePortal"
                  type="checkbox"
                  checked={values.enablePortal}
                  onChange={onChange}
                  className={styles.checkboxInput}
                />
                <span>Allow portal access for this customer</span>
              </label>
            </FieldRow>
          </div>
        </div>
      </div>

      {/* Panel 2: Address */}
      <div role="tabpanel" aria-labelledby="tab-address" hidden={activeTab !== 'address'}>
        <div className={styles.tabPanelBody}>
          <div className={styles.addressColumns}>
            <AddressColumn
              prefix="billingAddress"
              title="Billing Address"
              address={values.billingAddress}
              onFieldChange={onAddressChange}
            />
            <AddressColumn
              prefix="shippingAddress"
              title="Shipping Address"
              address={values.shippingAddress}
              onFieldChange={onAddressChange}
              headerAction={
                <button
                  type="button"
                  onClick={onCopyBillingToShipping}
                  className={styles.copyAddressBtn}
                >
                  <Copy size={13} aria-hidden="true" />
                  Copy billing address
                </button>
              }
            />
          </div>
        </div>
      </div>

      {/* Panel 3: Contact Persons */}
      <div
        role="tabpanel"
        aria-labelledby="tab-contact-persons"
        hidden={activeTab !== 'contact-persons'}
      >
        <div className={styles.tabPanelBody}>
          <div className={styles.contactList}>
            {values.contactPersons.map((person, index) => {
              const emailErr = errors[`contactEmail_${index}`]
              const workErr = errors[`contactWorkPhone_${index}`]
              const mobileErr = errors[`contactMobile_${index}`]

              return (
                <div key={person.id} className={styles.contactCard}>
                  <div className={styles.contactCardHead}>
                    <span className={styles.contactTitle}>Contact Person {index + 1}</span>
                    {values.contactPersons.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveContactPerson(person.id)}
                        className={styles.removeContactBtn}
                        aria-label={`Remove Contact Person ${index + 1}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className={styles.contactGrid}>
                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-salutation-${index}`} className={styles.subLabel}>
                        Salutation
                      </label>
                      <SelectInput
                        id={`cp-salutation-${index}`}
                        name={`contactPersons.${index}.salutation`}
                        value={person.salutation}
                        onChange={(e) => onContactChange(index, 'salutation', e.target.value)}
                        options={SALUTATIONS}
                        placeholder="Salutation"
                      />
                    </div>

                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-first-${index}`} className={styles.subLabel}>
                        First Name
                      </label>
                      <TextInput
                        id={`cp-first-${index}`}
                        placeholder="First Name"
                        value={person.firstName}
                        onChange={(e) => onContactChange(index, 'firstName', e.target.value)}
                      />
                    </div>

                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-last-${index}`} className={styles.subLabel}>
                        Last Name
                      </label>
                      <TextInput
                        id={`cp-last-${index}`}
                        placeholder="Last Name"
                        value={person.lastName}
                        onChange={(e) => onContactChange(index, 'lastName', e.target.value)}
                      />
                    </div>

                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-email-${index}`} className={styles.subLabel}>
                        Email Address
                      </label>
                      <TextInput
                        id={`cp-email-${index}`}
                        type="email"
                        inputMode="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="name@company.com"
                        value={person.email}
                        onChange={(e) => onContactChange(index, 'email', e.target.value)}
                        invalid={Boolean(emailErr)}
                      />
                      {emailErr && <p className={styles.errorText}>{emailErr}</p>}
                    </div>

                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-work-${index}`} className={styles.subLabel}>
                        Work Phone
                      </label>
                      <TextInput
                        id={`cp-work-${index}`}
                        type="tel"
                        inputMode="tel"
                        placeholder="Work Phone"
                        value={person.workPhone}
                        onChange={(e) => onContactChange(index, 'workPhone', e.target.value)}
                        invalid={Boolean(workErr)}
                      />
                      {workErr && <p className={styles.errorText}>{workErr}</p>}
                    </div>

                    <div className={styles.addressRow}>
                      <label htmlFor={`cp-mobile-${index}`} className={styles.subLabel}>
                        Mobile
                      </label>
                      <TextInput
                        id={`cp-mobile-${index}`}
                        type="tel"
                        inputMode="tel"
                        placeholder="Mobile"
                        value={person.mobile}
                        onChange={(e) => onContactChange(index, 'mobile', e.target.value)}
                        invalid={Boolean(mobileErr)}
                      />
                      {mobileErr && <p className={styles.errorText}>{mobileErr}</p>}
                    </div>
                  </div>
                </div>
              )
            })}

            <div>
              <button type="button" onClick={onAddContactPerson} className={styles.addContactBtn}>
                <Plus size={15} aria-hidden="true" />
                Add Contact Person
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default CustomerTabPanels
