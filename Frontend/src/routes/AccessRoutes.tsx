import { Navigate, Outlet } from 'react-router'
import { useAuthStore } from '@/stores/auth-store'
import { getRoleHomePath } from '@/lib/role-home'

export function ReaderHomeRoute() {
  const user = useAuthStore((state) => state.user)

  if (user && user.role !== 'Reader' && user.role !== 'Publisher') {
    return <Navigate to={getRoleHomePath(user)} replace />
  }

  return <Outlet />
}

export function SupportAccessRoute() {
  const user = useAuthStore((state) => state.user)

  if (user?.role === 'Publisher') {
    return <Navigate to={getRoleHomePath(user)} replace />
  }
  return <Outlet />
}

export function ReaderAccessRoute() {
  const user = useAuthStore((state) => state.user)

  if (user?.role !== 'Reader') {
    return <Navigate to={user ? getRoleHomePath(user) : '/login'} replace />
  }
  return <Outlet />
}
