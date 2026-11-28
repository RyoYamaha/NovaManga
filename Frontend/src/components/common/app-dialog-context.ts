import { createContext, useContext } from 'react'

export interface DialogOptions {
  title: string
  description: string
  confirmLabel?: string
}

export interface ConfirmOptions extends DialogOptions {
  cancelLabel?: string
  tone?: 'default' | 'destructive'
}

interface AppDialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  alert: (options: DialogOptions) => Promise<void>
}

export const AppDialogContext = createContext<AppDialogContextValue | null>(null)

export function useAppDialog() {
  const context = useContext(AppDialogContext)
  if (!context) {
    throw new Error('useAppDialog must be used within AppDialogProvider')
  }
  return context
}
