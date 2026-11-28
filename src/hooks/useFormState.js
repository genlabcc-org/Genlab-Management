import { useState } from 'react'

/**
 * Small form helper shared by the "add" modals.
 * `validate(values)` returns an errors object; `save(values)` returns a promise.
 */
export function useFormState(initial, validate) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const handleChange = (event) => {
    const { name, value } = event.target
    setValues((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
    setSubmitError('')
  }

  const reset = (next = initial) => {
    setValues(next)
    setErrors({})
    setSubmitError('')
    setSaving(false)
  }

  /** Validates, then runs `save`; resolves true on success. */
  const submit = async (save, toMessage = (e) => e.message) => {
    if (saving) return false
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return false
    setSaving(true)
    try {
      await save(values)
      setSaving(false)
      return true
    } catch (error) {
      setSubmitError(toMessage(error))
      setSaving(false)
      return false
    }
  }

  return { values, setValues, errors, saving, submitError, handleChange, reset, submit }
}
