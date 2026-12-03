import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './routes/ProtectedRoute.jsx'
import PublicRoute from './routes/PublicRoute.jsx'
import LoginPage from './pages/Login/LoginPage.jsx'
import DashboardPage from './pages/Dashboard/DashboardPage.jsx'
import EmployeesPage from './pages/Employees/EmployeesPage.jsx'
import EmployeeDetailPage from './pages/EmployeeDetail/EmployeeDetailPage.jsx'
import EmployeeOnboardingPage from './pages/Onboarding/EmployeeOnboardingPage.jsx'
import ClientOnboardingPage from './pages/Onboarding/ClientOnboardingPage.jsx'
import EmployeeDashboardPage from './pages/EmployeeDashboard/EmployeeDashboardPage.jsx'
import AttendancePage from './pages/Attendance/AttendancePage.jsx'
import LeavesPage from './pages/Leaves/LeavesPage.jsx'
import ComingSoonPage from './pages/ComingSoon/ComingSoonPage.jsx'
import DashboardLayout from './layouts/DashboardLayout/DashboardLayout.jsx'

function App() {
  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route
            path="/"
            element={<HomeRoute />}
          />
          <Route path="/employee-dashboard" element={<EmployeeDashboardPage />} />
          <Route path="/employee-dashboard/attendance" element={<EmployeeDashboardPage />} />
          <Route path="/employee-dashboard/leaves" element={<EmployeeDashboardPage />} />
          <Route path="/employees" element={<EmployeesPage />} />
          <Route path="/employees/:id" element={<EmployeeDetailPage />} />
          <Route path="/attendance" element={<AttendancePage />} />
          <Route path="/leaves" element={<LeavesPage />} />
          <Route path="/onboarding/employee" element={<EmployeeOnboardingPage />} />
          <Route path="/onboarding/client" element={<ClientOnboardingPage />} />
          <Route path="*" element={<ComingSoonPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function HomeRoute() {
  let role = 'admin'
  try {
    role = localStorage.getItem('genlab.auth.role') || 'admin'
  } catch {
    // Use the HR dashboard when browser storage is unavailable.
  }
  return role === 'employee' ? <Navigate to="/employee-dashboard" replace /> : <DashboardPage />
}

export default App
