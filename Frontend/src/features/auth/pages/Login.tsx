import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { isAxiosError } from 'axios'
import { LockKeyhole, UserRound } from 'lucide-react'
import { decodeJwtPayload } from '@/lib/jwt'
import { getRoleHomePath } from '@/lib/role-home'
import { authService } from '@/features/auth/api/auth.service'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import type { LoginDto, User } from '@/features/auth/types/auth'






const schema = z.object({
  usernameOrEmail: z.string().trim().min(1, 'Nhập tên đăng nhập hoặc email'),
  password: z.string().min(1, 'Nhập mật khẩu'),
})

export function Login() {
  const navigate = useNavigate()






  const setAuth = useAuthStore((s) => s.setAuth)
  const setAccessToken = useAuthStore((s) => s.setAccessToken)
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const user = useAuthStore((s) => s.user)
  const [serverError, setServerError] = useState<string | null>(null)


  const { register, handleSubmit,formState: { errors, isSubmitting }} = useForm<LoginDto>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to={getRoleHomePath(user)} replace />




  const onSubmit = async (values: LoginDto) => {
    setServerError(null)
    try {

      const { data } = await authService.login(values)



      const payload = decodeJwtPayload(data.accessToken)


      setAccessToken(data.accessToken)
      let profile: User
      try {
        profile = (await authService.me()).data
      } catch (error) {
        clearAuth()
        throw error
      }
      const authenticatedUser: User = {
        ...profile,
        id: payload.sub,
        role: payload.role,
        username: payload.username,
      }
      setAuth(data.accessToken, data.refreshToken, authenticatedUser)
      navigate(getRoleHomePath(authenticatedUser), { replace: true })
    } catch (err) {

      const status = isAxiosError(err) ? err.response?.status : undefined
      const responseData = isAxiosError(err) ? err.response?.data : undefined
      const errorCode =
        typeof responseData === 'object' && responseData !== null && 'code' in responseData
          ? responseData.code
          : undefined
      setServerError(
        errorCode === 'ACCOUNT_LOCKED'
          ? 'Tài khoản của bạn đã bị khóa bởi quản trị viên.'
          : status === 401 || status === 400
            ? 'Sai tài khoản hoặc mật khẩu.'
            : 'Không kết nối được máy chủ. Thử lại sau.',
      )
    }
  }




  return (
    <div className="mx-auto w-full max-w-md space-y-6 rounded-2xl border border-border/70 bg-card p-6 shadow-lg shadow-black/[0.04] sm:p-8">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Chào mừng trở lại</h1>
        <p className="text-sm text-muted-foreground">Đăng nhập để tiếp tục với NovaManga.</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>



        <div className="space-y-2">
          <Label htmlFor="usernameOrEmail" className="text-sm font-medium">Tên đăng nhập hoặc email</Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="usernameOrEmail"
              autoComplete="username"
              placeholder="Nhập tên đăng nhập hoặc email"
              className="h-11 rounded-lg bg-background pl-10"
              {...register('usernameOrEmail')}
            />
          </div>
          {errors.usernameOrEmail && (
            <p className="text-xs text-destructive">{errors.usernameOrEmail.message}</p>
          )}
        </div>


        <div className="space-y-2">
          <Label htmlFor="password" className="text-sm font-medium">Mật khẩu</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              className="h-11 rounded-lg bg-background pl-10"
              {...register('password')}
            />
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>


        {serverError && (
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            {serverError}
          </p>
        )}


        <Button type="submit" className="h-11 w-full rounded-lg text-base font-semibold" disabled={isSubmitting}>
          {isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </Button>
      </form>


      <p className="text-center text-sm text-muted-foreground">
        Chưa có tài khoản?{' '}
        <Link to="/register" className="font-semibold text-primary underline-offset-4 hover:underline">
          Đăng ký
        </Link>
      </p>
    </div>
  )
}

export default Login
