import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import FullPageLoader from '../components/common/FullPageLoader/FullPageLoader.jsx'

function PublicRoute() {
  const { isAuthenticated, initializing } = useAuth()
  const location = useLocation()

  if (initializing) return <FullPageLoader />
  if (isAuthenticated) {
    return <Navigate to={location.state?.from?.pathname || '/'} replace />
  }
  return <Outlet />
}

export default PublicRoute
