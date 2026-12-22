import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { isValidEmail } from '../../../utils/validators.js'
import GoogleButton from '../GoogleButton/GoogleButton.jsx'
import styles from './LoginForm.module.css'

const LOGIN_TABS = [
  { id: 'employee', label: 'Employee login', icon: User },
  { id: 'admin', label: 'Admin login', icon: ShieldCheck },
]

function validate({ email, password }) {
  const errors = {}
  if (!email.trim()) errors.email = 'Email is required.'
  else if (!isValidEmail(email)) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Password is required.'
  else if (password.length < 6) errors.password = 'Password must be at least 6 characters.'
  return errors
}

function LoginForm() {
  const { login, loginGoogle, resetPassword, redirectError, clearRedirectError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [roleTab, setRoleTab] = useState('employee') // 'employee' | 'admin'
  const [values, setValues] = useState({ email: '', password: '', remember: true })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(null) // 'email' | 'google' | 'reset' | null

  const isEmployee = roleTab === 'employee'

  const goToApp = () => {
    try {
      localStorage.setItem('genlab.auth.role', roleTab)
    } catch {
      /* ignore */
    }
    const destination =
      roleTab === 'employee' ? '/employee-dashboard' : location.state?.from?.pathname || '/'
    navigate(destination, { replace: true })
  }

  const handleTabChange = (nextTab) => {
    setRoleTab(nextTab)
    setErrors({})
    setFormError('')
    clearRedirectError()
    setNotice('')
  }

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
    setFormError('')
    setNotice('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setPending('email')
    try {
      await login({ ...values, portal: roleTab })
      goToApp()
    } catch (error) {
      setFormError(error.message)
      setPending(null)
    }
  }

  const handleGoogle = async () => {
    setFormError('')
    clearRedirectError()
    setNotice('')
    setPending('google')
    try {
      const signedInUser = await loginGoogle(values.remember, roleTab)
      if (signedInUser) goToApp()
    } catch (error) {
      if (!error.silent) setFormError(error.message)
      setPending(null)
    }
  }

  const handleForgot = async (event) => {
    event.preventDefault()
    setFormError('')
    setNotice('')
    if (!isValidEmail(values.email)) {
      setErrors((prev) => ({ ...prev, email: 'Enter your email above to reset your password.' }))
      return
    }
    setPending('reset')
    try {
      await resetPassword(values.email)
      setNotice(`If an account exists for ${values.email.trim()}, a reset link is on its way.`)
    } catch (error) {
      setFormError(error.message)
    }
    setPending(null)
  }

  const busy = pending !== null

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.tabs} role="tablist" aria-label="Login type">
        {LOGIN_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={roleTab === id}
            className={`${styles.tab} ${roleTab === id ? styles.tabActive : ''}`}
            onClick={() => handleTabChange(id)}
            disabled={busy}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <header className={styles.header}>
        <h2 className={styles.title}>{isEmployee ? 'Employee login' : 'Welcome back'}</h2>
        <p className={styles.subtitle}>
          {isEmployee
            ? 'Sign in with your organizational email to continue.'
            : 'Sign in with your admin account to continue.'}
        </p>
      </header>

      <div className={styles.field}>
        <label htmlFor="email" className={styles.label}>
          {isEmployee ? 'Organizational email' : 'Email address'}
        </label>
        <div className={`${styles.inputWrap} ${errors.email ? styles.invalid : ''}`}>
          <Mail size={18} className={styles.inputIcon} />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={isEmployee ? 'employee@genlab.io' : 'you@genlab.io'}
            className={styles.input}
            value={values.email}
            onChange={handleChange}
            aria-invalid={Boolean(errors.email)}
          />
        </div>
        {errors.email && <p className={styles.error}>{errors.email}</p>}
      </div>

      <div className={styles.field}>
        <label htmlFor="password" className={styles.label}>
          Password
        </label>
        <div className={`${styles.inputWrap} ${errors.password ? styles.invalid : ''}`}>
          <Lock size={18} className={styles.inputIcon} />
          <input
            id="password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Enter your password"
            className={styles.input}
            value={values.password}
            onChange={handleChange}
            aria-invalid={Boolean(errors.password)}
          />
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {errors.password && <p className={styles.error}>{errors.password}</p>}
      </div>

      <div className={styles.optionsRow}>
        <label className={styles.remember}>
          <input
            type="checkbox"
            name="remember"
            checked={values.remember}
            onChange={handleChange}
            className={styles.checkbox}
          />
          Keep me signed in
        </label>
        <button type="button" className={styles.link} onClick={handleForgot} disabled={busy}>
          {pending === 'reset' ? 'Sending…' : 'Forgot password?'}
        </button>
      </div>

      {(formError || redirectError) && (
        <p className={styles.formError}>{formError || redirectError}</p>
      )}
      {notice && <p className={styles.notice}>{notice}</p>}

      <button type="submit" className={styles.submit} disabled={busy}>
        {pending === 'email' ? 'Signing in…' : 'Sign in'}
        {pending !== 'email' && <ArrowRight size={18} />}
      </button>

      <div className={styles.divider}>
        <span>or</span>
      </div>

      <GoogleButton onClick={handleGoogle} loading={pending === 'google'} disabled={busy} />
    </form>
  )
}

export default LoginForm
