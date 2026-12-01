import { useCallback, useState } from 'react'
import { useEmployees } from '../../context/EmployeesContext.jsx'
import { useAttendanceByDate } from '../../hooks/useAttendance.js'
import { useClients, useMyTasks, useProjects } from '../../hooks/useCollections.js'
import { toISODate } from '../../utils/date.js'
import Toast from '../../components/common/Toast/Toast.jsx'
import WelcomeBanner from '../../components/dashboard/WelcomeBanner/WelcomeBanner.jsx'
import StatsOverview from '../../components/dashboard/StatsOverview/StatsOverview.jsx'
import RecentActivity from '../../components/dashboard/RecentActivity/RecentActivity.jsx'
import AddProjectModal from '../../components/projects/AddProjectModal/AddProjectModal.jsx'
import AddClientModal from '../../components/clients/AddClientModal/AddClientModal.jsx'
import AddTaskModal from '../../components/tasks/AddTaskModal/AddTaskModal.jsx'
import styles from './DashboardPage.module.css'

function DashboardPage() {
  const { employees, loading: employeesLoading } = useEmployees()
  const { projects, loading: projectsLoading, error: projectsError } = useProjects()
  const { clients, loading: clientsLoading, error: clientsError } = useClients()
  const { tasks, loading: tasksLoading } = useMyTasks()
  const { records: todayAttendance } = useAttendanceByDate(toISODate())

  const [modal, setModal] = useState(null) // 'project' | 'client' | 'task' | null
  const [taskCategory, setTaskCategory] = useState('general')
  const [toast, setToast] = useState('')
  const clearToast = useCallback(() => setToast(''), [])
  const closeModal = () => setModal(null)

  const openTask = (category = 'general') => {
    setTaskCategory(category)
    setModal('task')
  }

  const handleQuickAction = (id) => {
    if (id === 'add-project') setModal('project')
    if (id === 'add-client') setModal('client')
    if (id === 'create-task') openTask()
    if (id === 'send-email') window.location.href = 'mailto:'
  }

  return (
    <div className={styles.page}>
      <WelcomeBanner tasks={tasks} onAction={handleQuickAction} />

      <StatsOverview
        employees={employees}
        projects={projects}
        tasks={tasks}
        todayAttendance={todayAttendance}
        loading={employeesLoading || projectsLoading || tasksLoading}
      />

      <RecentActivity
        projects={{ items: projects, loading: projectsLoading, error: projectsError }}
        employees={{ items: employees, loading: employeesLoading }}
        clients={{ items: clients, loading: clientsLoading, error: clientsError }}
        onAddProject={() => setModal('project')}
        onAddClient={() => setModal('client')}
      />

      {/* Forms mount only while open, so every open starts with an empty form. */}
      {modal === 'project' && (
        <AddProjectModal
          open
          onClose={closeModal}
          onSaved={setToast}
          onAddClient={() => setModal('client')}
        />
      )}
      {modal === 'client' && <AddClientModal open onClose={closeModal} onSaved={setToast} />}
      {modal === 'task' && (
        <AddTaskModal open onClose={closeModal} onSaved={setToast} defaultCategory={taskCategory} />
      )}

      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

export default DashboardPage
