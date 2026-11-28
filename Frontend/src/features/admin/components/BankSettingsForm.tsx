import type { FormEventHandler } from 'react'
import { Building, CreditCard, Edit3, Save, Settings2, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { BankSettings } from '@/services/finance.service'

export interface BankSettingsFormValues {
  bankName: string
  bankBin: string
  bankAccountNumber: string
  bankAccountName: string
}

interface BankSettingsFormProps {
  settings?: BankSettings
  isLoading: boolean
  isError: boolean
  form: BankSettingsFormValues
  isSaving: boolean
  isEditing: boolean
  errorMessage?: string
  onFieldChange: (field: keyof BankSettingsFormValues, value: string) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onRetry: () => void
  onSubmit: FormEventHandler<HTMLFormElement>
}

export function BankSettingsForm({
  settings,
  isLoading,
  isError,
  form,
  isSaving,
  isEditing,
  errorMessage,
  onFieldChange,
  onStartEdit,
  onCancelEdit,
  onRetry,
  onSubmit,
}: BankSettingsFormProps) {
  if (isLoading) {
    return (
      <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#131b26] p-10 text-center text-sm text-muted-foreground">
        <CreditCard className="h-6 w-6 animate-pulse text-primary" />
        <span>Đang tải cấu hình tài khoản nhận tiền...</span>
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-6 sm:flex-row sm:items-center">
        <p className="text-sm text-destructive">Không tải được cấu hình ngân hàng.</p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry} className="rounded-xl">
          Thử lại
        </Button>
      </div>
    )
  }

  if (settings?.configured && !isEditing) {
    return (
      <div className="flex flex-col justify-between space-y-5 rounded-2xl border border-white/10 bg-[#131b26] p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <CreditCard className="h-5 w-5 text-primary" /> Tài khoản nhận tiền nạp
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tài khoản này được dùng để tạo VietQR cho các đơn nạp mới.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onStartEdit}
            className="gap-1.5 rounded-xl border-white/10 text-xs font-bold hover:border-primary/50"
          >
            <Edit3 className="h-3.5 w-3.5 text-primary" /> Chỉnh sửa
          </Button>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#1a2538] via-[#141d2c] to-[#0d1420] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-primary/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 -left-12 h-44 w-44 rounded-full bg-sky-500/10 blur-2xl" />
          <div className="relative z-10 flex flex-col justify-between space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Building className="h-4 w-4 text-sky-400" />
                  <span className="text-base font-black uppercase tracking-wide text-white">
                    {settings.bankName}
                  </span>
                </div>
                <span className="inline-block text-[11px] font-semibold text-muted-foreground">
                  Mã BIN: <span className="font-mono text-slate-300">{settings.bankBin}</span>
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" /> Đang áp dụng
              </span>
            </div>

            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Số tài khoản nhận
              </p>
              <p className="break-all font-mono text-xl font-black tracking-wider text-white sm:text-2xl">
                {settings.bankAccountNumber}
              </p>
            </div>

            <div className="flex items-end justify-between border-t border-white/10 pt-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Tên chủ tài khoản
                </p>
                <p className="mt-0.5 text-sm font-black uppercase tracking-wide text-white">
                  {settings.bankAccountName}
                </p>
              </div>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                VietQR
              </span>
            </div>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Thay đổi tài khoản sẽ chỉ áp dụng cho các yêu cầu nạp tiền mới.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-white/10 bg-[#131b26] p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Settings2 className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div>
            <h2 className="font-semibold">
              {settings?.configured ? 'Chỉnh sửa tài khoản nhận tiền nạp' : 'Thiết lập tài khoản nhận tiền nạp'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Thông tin này được lưu vào đơn mới và dùng để tạo VietQR.
            </p>
          </div>
        </div>
        {settings?.configured && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancelEdit} className="rounded-xl text-xs">
            <X className="mr-1 h-4 w-4" /> Hủy
          </Button>
        )}
      </div>

      <>
          <div className="grid gap-3.5 pt-1 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Tên ngân hàng
              <Input required maxLength={100} value={form.bankName} onChange={(event) => onFieldChange('bankName', event.target.value)} className="bg-[#0b0f17] text-sm font-medium normal-case tracking-normal text-white" />
            </label>
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Bank BIN
              <Input required pattern="[A-Za-z0-9]{3,20}" maxLength={20} value={form.bankBin} onChange={(event) => onFieldChange('bankBin', event.target.value)} className="bg-[#0b0f17] font-mono text-sm text-white" />
            </label>
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Số tài khoản
              <Input required pattern="[0-9]{6,30}" maxLength={30} value={form.bankAccountNumber} onChange={(event) => onFieldChange('bankAccountNumber', event.target.value)} className="bg-[#0b0f17] font-mono text-sm text-white" />
            </label>
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Tên chủ tài khoản
              <Input required maxLength={100} value={form.bankAccountName} onChange={(event) => onFieldChange('bankAccountName', event.target.value)} className="bg-[#0b0f17] text-sm font-semibold uppercase tracking-normal text-white" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
            <Button type="submit" disabled={isSaving} className="gap-2 rounded-xl px-5 font-bold">
              <Save className="h-4 w-4" />
              {isSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
            </Button>
            <span className="text-xs text-muted-foreground">
              {settings?.configured
                ? 'Đã cấu hình tài khoản nhận.'
                : 'Chưa cấu hình; người dùng chưa thể tạo đơn nạp.'}
            </span>
          </div>
          {errorMessage && (
            <p className="text-sm text-destructive" role="alert">{errorMessage}</p>
          )}
      </>
    </form>
  )
}
