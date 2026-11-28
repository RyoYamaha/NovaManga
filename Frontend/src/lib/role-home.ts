import type { User } from '@/features/auth/types/auth'

export function getRoleHomePath(user: Pick<User, 'role' | 'onboardingCompletedAt'> | null | undefined) {
  if (!user) return '/'

  switch (user.role) {
    case 'Admin':
      return '/admin/dashboard'
    case 'Author':
      return '/author/dashboard'
    case 'Publisher':
      return '/publisher/dashboard'
    case 'Reader':
      return user.onboardingCompletedAt ? '/' : '/onboarding'
  }
}
