import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { FinanceProvider } from './context/FinanceContext.jsx'
import { useAuth } from './context/AuthContext.jsx'
import ProtectedRoute from './routes/ProtectedRoute.jsx'
import PublicRoute from './routes/PublicRoute.jsx'
import LoginPage from './pages/Login/LoginPage.jsx'
import DashboardPage from './pages/Dashboard/DashboardPage.jsx'
import EmployeesPage from './pages/Employees/EmployeesPage.jsx'
import EmployeeDetailPage from './pages/EmployeeDetail/EmployeeDetailPage.jsx'
import EmployeeOnboardingPage from './pages/Onboarding/EmployeeOnboardingPage.jsx'
import ClientOnboardingPage from './pages/Onboarding/ClientOnboardingPage.jsx'
import ClientsPage from './pages/Clients/ClientsPage.jsx'
import LeadsPage from './pages/Leads/LeadsPage.jsx'
import ServicesCatalogPage from './pages/Services/ServicesCatalogPage.jsx'
import FinancePage from './pages/Finance/FinancePage.jsx'
import EmployeeDashboardPage from './pages/EmployeeDashboard/EmployeeDashboardPage.jsx'
import EmployeeTasksCalendarPage from './pages/EmployeeTasks/EmployeeTasksCalendarPage.jsx'
import EmployeeTasksListPage from './pages/EmployeeTasks/EmployeeTasksListPage.jsx'
import EmployeeTaskReportPage from './pages/EmployeeTasks/EmployeeTaskReportPage.jsx'
import AttendancePage from './pages/Attendance/AttendancePage.jsx'
import AttendanceDayPage from './pages/AttendanceDay/AttendanceDayPage.jsx'
import AnnouncementsPage from './pages/Announcements/AnnouncementsPage.jsx'
import MovementRegisterPage from './pages/Movement/MovementRegisterPage.jsx'
import LeavesPage from './pages/Leaves/LeavesPage.jsx'
import LeaveCalendarPage from './pages/LeaveCalendar/LeaveCalendarPage.jsx'
import OrganizationsPage from './pages/Organizations/OrganizationsPage.jsx'
import RolesPage from './pages/Roles/RolesPage.jsx'
import ProjectsPage from './pages/Projects/ProjectsPage.jsx'
import TasksPage from './pages/Tasks/TasksPage.jsx'
import PlannerPage from './pages/Planner/PlannerPage.jsx'
import SettingsPage from './pages/Settings/SettingsPage.jsx'
import AuditLogPage from './pages/AuditLog/AuditLogPage.jsx'
import ComingSoonPage from './pages/ComingSoon/ComingSoonPage.jsx'
import DashboardLayout from './layouts/DashboardLayout/DashboardLayout.jsx'

function AdminOnlyRoute() {
  const { isEmployeeRole } = useAuth()
  return isEmployeeRole ? <Navigate to="/employee-dashboard" replace /> : <Outlet />
}

function EmployeeOnlyRoute() {
  const { isEmployeeRole } = useAuth()
  return isEmployeeRole ? <Outlet /> : <Navigate to="/" replace />
}

function FallbackRoute() {
  const { isEmployeeRole } = useAuth()
  return isEmployeeRole ? <Navigate to="/employee-dashboard" replace /> : <ComingSoonPage />
}

function App() {
  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route
          element={
            <FinanceProvider>
              <DashboardLayout />
            </FinanceProvider>
          }
        >
          {/* Employee-only routes */}
          <Route element={<EmployeeOnlyRoute />}>
            <Route path="/employee-dashboard" element={<EmployeeDashboardPage />} />
            <Route path="/employee-dashboard/attendance" element={<EmployeeDashboardPage />} />
            <Route path="/employee-dashboard/movement" element={<MovementRegisterPage />} />
            <Route path="/employee-dashboard/leaves" element={<EmployeeDashboardPage />} />
            <Route path="/employee-dashboard/projects" element={<ProjectsPage />} />
            <Route path="/employee-dashboard/projects/:id" element={<ProjectsPage />} />
            <Route path="/employee-dashboard/tasks" element={<EmployeeTasksCalendarPage />} />
            <Route path="/employee-dashboard/tasks/list" element={<EmployeeTasksListPage />} />
            <Route path="/employee-dashboard/tasks/report" element={<EmployeeTaskReportPage />} />
            <Route path="/employee-dashboard/reimbursement" element={<FinancePage kind="claim" />} />
          </Route>

          {/* Admin-only routes */}
          <Route element={<AdminOnlyRoute />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/my-profile" element={<ComingSoonPage />} />
            <Route path="/approvals" element={<ComingSoonPage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/onboarding/employee" element={<EmployeeOnboardingPage />} />
            <Route path="/employees/:id/edit" element={<EmployeeOnboardingPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/attendance/:date" element={<AttendanceDayPage />} />
            <Route path="/movement" element={<MovementRegisterPage />} />
            <Route path="/leaves" element={<LeavesPage />} />
            <Route path="/calendar" element={<LeaveCalendarPage />} />
            <Route path="/announcements" element={<AnnouncementsPage />} />
            <Route path="/performance" element={<ComingSoonPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/onboarding/client" element={<ClientOnboardingPage />} />
            <Route path="/onboarding/client/:id/edit" element={<ClientOnboardingPage />} />
            <Route path="/leads" element={<LeadsPage />} />
            <Route path="/services" element={<ServicesCatalogPage />} />
            <Route path="/quotes" element={<ComingSoonPage />} />
            <Route path="/invoices" element={<FinancePage kind="invoice" />} />
            <Route path="/expenses" element={<FinancePage kind="expense" />} />
            <Route path="/reimbursement" element={<FinancePage kind="claim" />} />
            <Route path="/payments-received" element={<FinancePage kind="payment" />} />
            <Route path="/payroll" element={<FinancePage kind="payroll" />} />
            <Route path="/finance-reports" element={<FinancePage kind="report" />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectsPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/organizations" element={<OrganizationsPage />} />
            <Route path="/roles" element={<RolesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/audit-log" element={<AuditLogPage />} />
          </Route>

          {/* Shared routes (EmployeeDetailPage restricts employees to their own profile) */}
          <Route path="/employees/:id" element={<EmployeeDetailPage />} />

          <Route path="*" element={<FallbackRoute />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
