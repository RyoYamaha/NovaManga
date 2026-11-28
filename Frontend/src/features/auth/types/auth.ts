



export type Role = 'Reader' | 'Author' | 'Publisher' | 'Admin'





export interface User {
  id: string
  role: Role
  username?: string
  email?: string
  bio?: string | null
  onboardingCompletedAt?: string | null
}

export interface JwtPayload {
  sub: string
  role: Role
  username?: string
  iat?: number
  exp?: number
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
}





export interface LoginDto {
  usernameOrEmail: string
  password: string
}

export interface RegisterDto {
  username: string
  email: string
  password: string
  role?: Role
}

export interface RegisterPublisherExternalDto {
  username: string
  email: string
  password: string
  organizationName: string
}
