import AuthBrandPanel from '../../components/auth/AuthBrandPanel/AuthBrandPanel.jsx'
import LoginForm from '../../components/auth/LoginForm/LoginForm.jsx'
import styles from './LoginPage.module.css'

function LoginPage() {
  return (
    <main className={styles.page}>
      <div className={styles.box}>
        <AuthBrandPanel />
        <section className={styles.formSide}>
          <LoginForm />
        </section>
      </div>
    </main>
  )
}

export default LoginPage
