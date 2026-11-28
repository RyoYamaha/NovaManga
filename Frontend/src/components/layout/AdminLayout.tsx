import { Navigate } from 'react-router'
import { useAuthStore } from '@/stores/auth-store'
import { getRoleHomePath } from '@/lib/role-home'
import { MainLayout } from './MainLayout'

export const AdminLayout = () => {
  const user = useAuthStore((s) => s.user)
  if (user?.role !== 'Admin') return <Navigate to={user ? getRoleHomePath(user) : '/login'} replace />
  return <MainLayout />
}
export default AdminLayout
