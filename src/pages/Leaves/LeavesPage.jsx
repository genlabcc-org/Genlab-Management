import { useCallback, useState } from 'react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useLeaveRequests } from '../../hooks/useCollections.js'
import ExpandableSearch from '../../components/common/ExpandableSearch/ExpandableSearch.jsx'
import Toast from '../../components/common/Toast/Toast.jsx'
import TopbarActions from '../../components/layout/Topbar/TopbarActions.jsx'
import LeaveRequestsCard from '../../components/dashboard/LeaveRequestsCard/LeaveRequestsCard.jsx'
import styles from './LeavesPage.module.css'

function LeavesPage() {
  const { employees } = useEmployees()
  const { leaves, loading, error } = useLeaveRequests()
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])

  return (
    <div className={styles.page}>
      <TopbarActions slot="search">
        <ExpandableSearch
          value={query}
          onChange={setQuery}
          placeholder="Search employee, type, or reason…"
          label="Search leave requests"
          width={240}
        />
      </TopbarActions>

      <LeaveRequestsCard
        leaves={leaves}
        loading={loading}
        error={error}
        employees={employees}
        query={query}
        onNotify={setToast}
      />

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default LeavesPage
