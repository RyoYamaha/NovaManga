import { Navigate } from 'react-router'
import { useAuthStore } from '@/stores/auth-store'
import { getRoleHomePath } from '@/lib/role-home'
import { MainLayout } from './MainLayout'

export const PublisherLayout = () => {
  const user = useAuthStore((s) => s.user)
  if (user?.role !== 'Publisher' && user?.role !== 'Admin') {
    return <Navigate to={user ? getRoleHomePath(user) : '/login'} replace />
  }
  return <MainLayout />
}
export default PublisherLayout
