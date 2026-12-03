import { useCallback, useState } from 'react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useLeaveRequests } from '../../hooks/useCollections.js'
import PageHeader from '../../components/common/PageHeader/PageHeader.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import LeaveRequestsCard from '../../components/dashboard/LeaveRequestsCard/LeaveRequestsCard.jsx'
import styles from './LeavesPage.module.css'

function LeavesPage() {
  const { employees } = useEmployees()
  const { leaves, loading, error } = useLeaveRequests()
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  return (
    <div className={styles.page}>
      <PageHeader
        title="Leave requests"
        subtitle="Review, approve, or reject employee leave applications."
      />

      <LeaveRequestsCard
        leaves={leaves}
        loading={loading}
        error={error}
        employees={employees}
        onNotify={setToast}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default LeavesPage
