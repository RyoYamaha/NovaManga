import { create } from 'zustand'
import type { User } from '@/features/auth/types/auth'

export const REFRESH_TOKEN_KEY = 'refresh_token'

interface AuthState {
  accessToken: string | null
  user: User | null
  isAuthenticated: boolean
  setAuth: (accessToken: string, refreshToken: string, user: User) => void
  setUser: (user: User) => void
  setAccessToken: (accessToken: string) => void
  clearAuth: () => void
  getRefreshToken: () => string | null
  setRefreshToken: (refreshToken: string) => void
}

export const useAuthStore = create<AuthState>((set) => ({

  accessToken: null,
  user: null,
  isAuthenticated: false,



  setAuth: (accessToken: string, refreshToken: string, user: User) => {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken)
    set({
      accessToken,
      user,
      isAuthenticated: true,
    })
  },
  setUser: (user: User) => set({ user }),


  setAccessToken: (accessToken: string) => {
    set({
      accessToken,
      isAuthenticated: true,
    })
  },


  setRefreshToken: (refreshToken: string) => {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken)
  },




  clearAuth: () => {
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    set({
      accessToken: null,
      user: null,
      isAuthenticated: false,
    })
  },


  getRefreshToken: () => {
    return localStorage.getItem(REFRESH_TOKEN_KEY)
  },
}))
