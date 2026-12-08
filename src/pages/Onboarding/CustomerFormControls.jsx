import {
  FieldRow,
  InfoTip,
  SelectOrTypeCombobox,
} from '../../components/common/HorizontalForm/HorizontalForm.jsx'
import { COUNTRY_CODES } from './customerOnboardingConstants.js'
import styles from './ClientOnboardingPage.module.css'

export { FieldRow, InfoTip }

export function CompanyNameCombobox({ emptyMessage, placeholder, ...props }) {
  return (
    <SelectOrTypeCombobox
      {...props}
      autoComplete="organization"
      ariaLabel="Saved deal company names"
      placeholder={placeholder || 'Select from saved deals or enter company name'}
      emptyMessage={emptyMessage || 'No saved deals yet — type a company name above'}
    />
  )
}

export function DisplayNameCombobox(props) {
  return (
    <SelectOrTypeCombobox
      {...props}
      required
      ariaLabel="Display name suggestions"
      emptyMessage="Type a name above or fill Company / Primary Contact"
    />
  )
}

/**
 * Unified country-code + tel input matching the Work Phone / Mobile split controls.
 */
export function PhoneSplitInput({
  id,
  codeName,
  numberName,
  codeValue,
  numberValue,
  placeholder,
  autoComplete,
  onChange,
  invalid,
  ariaLabel,
}) {
  return (
    <div className={`${styles.phoneGroup} ${invalid ? styles.controlInvalid : ''}`}>
      <select
        name={codeName}
        aria-label={`${ariaLabel} country code`}
        value={codeValue}
        onChange={onChange}
        className={styles.phoneCodeSelect}
      >
        {COUNTRY_CODES.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <span className={styles.phoneDivider} aria-hidden="true" />
      <input
        id={id}
        name={numberName}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={numberValue}
        onChange={onChange}
        aria-invalid={invalid || undefined}
        className={styles.phoneNumberInput}
      />
    </div>
  )
}
