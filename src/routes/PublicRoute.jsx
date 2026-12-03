import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import FullPageLoader from '../components/common/FullPageLoader/FullPageLoader.jsx'

function PublicRoute() {
  const { isAuthenticated, isEmployeeRole, initializing } = useAuth()
  const location = useLocation()

  if (initializing) return <FullPageLoader />
  if (isAuthenticated) {
    const dest = isEmployeeRole ? '/employee-dashboard' : location.state?.from?.pathname || '/'
    return <Navigate to={dest} replace />
  }
  return <Outlet />
}

export default PublicRoute
