import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { isAxiosError } from 'axios'
import { FileText, ImagePlus, X } from 'lucide-react'
import { publisherService } from '@/features/creator/api/publisher.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'






const schema = z.object({
  organizationName: z.string().trim().min(2, 'Tối thiểu 2 ký tự').max(100, 'Tối đa 100 ký tự'),
})
type FormValues = z.infer<typeof schema>

export function PublisherRegister() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [serverError, setServerError] = useState<string | null>(null)
  const [verificationFile, setVerificationFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const verificationInputRef = useRef<HTMLInputElement>(null)






  const me = useQuery({
    queryKey: ['publisher-me'],
    retry: false,
    queryFn: async () => (await publisherService.getMe()).data,
  })


  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  const isResubmission = me.data?.verificationStatus === 'Rejected'

  useEffect(() => {
    if (isResubmission && me.data) {
      setValue('organizationName', me.data.organizationName)
    }
  }, [isResubmission, me.data, setValue])


  if (me.isLoading) return <p className="text-sm text-muted-foreground">Đang kiểm tra hồ sơ...</p>


  if (me.data && me.data.verificationStatus !== 'Rejected') {
    return <Navigate to="/publisher/status" state={{ publisher: me.data }} replace />
  }




  const notRegistered = isAxiosError(me.error) && me.error.response?.status === 404
  if (me.isError && !notRegistered) {
    return <p className="text-sm">Không kiểm tra được hồ sơ Publisher. Thử lại sau.</p>
  }




  const onSubmit = async (values: FormValues) => {
    setServerError(null)
    if (!verificationFile) {
      setFileError('Vui lòng chụp ảnh hoặc chọn giấy tờ xác minh.')
      return
    }

    try {
      await publisherService.register(values, verificationFile)


      await qc.invalidateQueries({ queryKey: ['publisher-me'] })


      navigate('/publisher/status', { replace: true })
    } catch (err) {

      const status = isAxiosError(err) ? err.response?.status : undefined
      setServerError(
        status === 409
          ? 'Tài khoản này đã đăng ký Publisher.'
          : status === 413
            ? 'Tệp quá lớn. Vui lòng chọn tệp tối đa 10 MB.'
          : status === 400
            ? 'Thông tin không hợp lệ.'
            : 'Không kết nối được máy chủ. Thử lại sau.',
      )
    }
  }




  return (
    <div className="mx-auto w-full max-w-lg space-y-6 py-10">

      <div className="space-y-1.5">
        <h1 className="text-2xl font-black tracking-tight text-foreground">
          {isResubmission ? 'Gửi lại giấy tờ xác minh' : 'Đăng ký Nhà xuất bản (Publisher)'}
        </h1>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {isResubmission
            ? 'Hồ sơ trước đó chưa được duyệt. Cập nhật tên tổ chức nếu cần và gửi lại giấy tờ để Ban quản trị kiểm tra lại.'
            : 'Nhập tên tổ chức và đính kèm giấy tờ chứng minh pháp nhân/giấy phép. Hồ sơ sẽ được ban quản trị xét duyệt trước khi kích hoạt tài khoản Publisher.'}
        </p>
      </div>


      <form onSubmit={handleSubmit(onSubmit)} className="rounded-2xl border border-white/10 bg-[#131b26] p-6 shadow-sm space-y-5" noValidate>
        {isResubmission && me.data?.verificationDocumentUrl && (
          <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-4 text-xs">
            <p className="font-bold text-foreground">Giấy tờ đã gửi trước đó</p>
            <a
              href={me.data.verificationDocumentUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex font-semibold text-primary underline"
            >
              Xem giấy tờ hiện tại
            </a>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Chọn một tệp mới bên dưới để thay thế giấy tờ cũ.
            </p>
          </div>
        )}


        <div className="space-y-1.5">
          <Label htmlFor="organizationName" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Tên tổ chức / Nhà xuất bản</Label>
          <Input id="organizationName" placeholder="Ví dụ: NXB Trẻ, Kim Đồng..." {...register('organizationName')} className="bg-[#0b0f17] border-white/10 rounded-xl text-xs h-10" />
          {errors.organizationName && (
            <p className="text-xs text-rose-400">{errors.organizationName.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="verificationFile" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Giấy tờ xác minh pháp nhân</Label>
          <p className="text-xs text-muted-foreground">
            Chụp ảnh giấy phép ĐKKD/giấy tờ của tổ chức hoặc tải ảnh hay tệp PDF lên (tối đa 10 MB).
          </p>
          <Input
            id="verificationFile"
            ref={verificationInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            capture="environment"
            className="bg-[#0b0f17] border-white/10 rounded-xl text-xs cursor-pointer"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null
              setVerificationFile(file)
              setFileError(null)
              setServerError(null)
              if (file && file.size > 10 * 1024 * 1024) {
                setVerificationFile(null)
                setFileError('Tệp quá lớn. Vui lòng chọn tệp tối đa 10 MB.')
                event.target.value = ''
              }
            }}
          />
          {verificationFile && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0f17] p-3 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                {verificationFile.type === 'application/pdf'
                  ? <FileText className="h-4 w-4 shrink-0 text-primary" />
                  : <ImagePlus className="h-4 w-4 shrink-0 text-primary" />}
                <span className="truncate font-medium text-foreground">{verificationFile.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  ({(verificationFile.size / (1024 * 1024)).toFixed(1)} MB)
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Bỏ tệp xác minh"
                className="h-8 w-8 rounded-lg"
                onClick={() => {
                  setVerificationFile(null)
                  if (verificationInputRef.current) verificationInputRef.current.value = ''
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
          {fileError && <p className="text-xs text-rose-400">{fileError}</p>}
        </div>


        {serverError && <p className="text-xs font-semibold text-rose-400 bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">{serverError}</p>}


        <Button type="submit" className="w-full rounded-xl font-bold py-2.5 mt-2" disabled={isSubmitting}>
          {isSubmitting
            ? 'Đang gửi...'
            : isResubmission
              ? 'Gửi lại giấy tờ xác minh'
              : 'Gửi hồ sơ đăng ký Publisher'}
        </Button>
      </form>
    </div>
  )
}

export default PublisherRegister

