import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { ArrowLeft, Clock, FileText, PauseCircle, RefreshCw, X, XCircle } from 'lucide-react'
import { publisherService } from '@/features/creator/api/publisher.service'
import { Button } from '@/components/ui/button'
import type { Publisher, PublisherVerificationStatus } from '@/features/creator/types/publisher'

type PendingStatus = Exclude<PublisherVerificationStatus, 'Approved'>

interface StatusConfig {
  badge: string
  badgeClass: string
  icon: ReactNode
  title: string
  description: string
}

// Backend không lưu lý do, nên chỉ dùng nội dung trung tính
const STATUS_CONFIG: Record<PendingStatus, StatusConfig> = {
  Pending: {
    badge: 'Đang xét duyệt',
    badgeClass: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
    icon: <Clock className="h-14 w-14 text-amber-500" />,
    title: 'Hồ sơ đang chờ xét duyệt',
    description:
      'Hồ sơ Publisher của bạn đã được gửi và đang chờ quản trị viên xét duyệt. Bạn sẽ dùng được các tính năng Publisher sau khi được chấp thuận.',
  },
  Rejected: {
    badge: 'Bị từ chối',
    badgeClass: 'bg-red-500/10 text-red-600 border-red-500/20',
    icon: <XCircle className="h-14 w-14 text-red-500" />,
    title: 'Hồ sơ chưa được phê duyệt',
    description: 'Hồ sơ Publisher của bạn chưa được chấp thuận. Vui lòng liên hệ bộ phận hỗ trợ để biết thêm chi tiết.',
  },
  Suspended: {
    badge: 'Tạm ngưng',
    badgeClass: 'bg-orange-500/10 text-orange-600 border-orange-500/20',
    icon: <PauseCircle className="h-14 w-14 text-orange-500" />,
    title: 'Quyền Publisher đang bị tạm ngưng',
    description: 'Quyền Publisher của bạn đang bị tạm ngưng. Vui lòng liên hệ bộ phận hỗ trợ để biết thêm chi tiết.',
  },
}

export function PublisherStatus() {
  const location = useLocation()
  const initial = (location.state as { publisher?: Publisher } | null)?.publisher

  const [publisher, setPublisher] = useState<Publisher | null>(initial ?? null)
  const [isLoading, setIsLoading] = useState(!initial)
  const [notRegistered, setNotRegistered] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isDocumentPreviewOpen, setIsDocumentPreviewOpen] = useState(false)

  useEffect(() => {
    if (publisher) return
    let cancelled = false
    publisherService
      .getMe()
      .then((res) => !cancelled && setPublisher(res.data))
      .catch((err) => {
        if (cancelled) return
        if (err.response?.status === 404) setNotRegistered(true)
        else setErrorMessage('Lỗi kết nối tới máy chủ khi kiểm tra hồ sơ.')
      })
      .finally(() => !cancelled && setIsLoading(false))

    return () => {
      cancelled = true
    }
  }, [publisher])

  useEffect(() => {
    if (!isDocumentPreviewOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDocumentPreviewOpen(false)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isDocumentPreviewOpen])

  if (isLoading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 text-center">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Đang tải thông tin hồ sơ Publisher...</p>
      </div>
    )
  }

  if (notRegistered) return <Navigate to="/publisher/register" replace />

  if (errorMessage || !publisher) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
        <XCircle className="h-10 w-10 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Không thể tải thông tin hồ sơ</h2>
        <p className="text-sm text-muted-foreground">{errorMessage ?? 'Đã có lỗi xảy ra.'}</p>
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Về trang chủ
        </Link>
      </div>
    )
  }

  if (publisher.verificationStatus === 'Approved') {
    return <Navigate to="/publisher/dashboard" replace />
  }

  const config = STATUS_CONFIG[publisher.verificationStatus]
  if (!config) return <Navigate to="/" replace /> // phòng khi backend thêm trạng thái mới
  const previewUrls = publisher.verificationDocumentPreviewUrls ?? []
  const isPdf = /\.pdf(?:$|[?#])/i.test(publisher.verificationDocumentUrl ?? '')

  return (
    <>
      <div className="mx-auto flex min-h-[70vh] max-w-lg items-center justify-center px-4 py-12">
        <div className="w-full rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mb-4 flex flex-col items-center gap-3">
            <div className="rounded-full bg-muted/60 p-4">{config.icon}</div>
            <span className={`inline-block rounded-full border px-3 py-1 text-xs font-semibold ${config.badgeClass}`}>
              {config.badge}
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight">{config.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Tổ chức: <span className="font-semibold text-foreground">{publisher.organizationName}</span>
          </p>
          {publisher.verificationDocumentUrl && (
            <button
              type="button"
              onClick={() => setIsDocumentPreviewOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary underline"
            >
              <FileText className="h-4 w-4" />
              Xem trước giấy tờ đã gửi
            </button>
          )}
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{config.description}</p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="outline" asChild className="rounded-xl border-white/10">
              <Link to="/">
                <ArrowLeft className="mr-1.5 h-4 w-4" /> Về trang chủ
              </Link>
            </Button>

            {publisher.verificationStatus === 'Rejected' && (
              <Button asChild className="rounded-xl font-bold">
                <Link to="/publisher/register">
                  Gửi lại giấy tờ xác minh
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {isDocumentPreviewOpen && publisher.verificationDocumentUrl && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsDocumentPreviewOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Xem trước giấy tờ Publisher"
            className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111827] shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileText className="h-4 w-4 text-sky-300" />
                Giấy tờ xác minh Publisher
              </div>
              <button
                type="button"
                onClick={() => setIsDocumentPreviewOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                aria-label="Đóng bản xem trước"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="min-h-0 flex-1 bg-slate-950">
              {previewUrls.length > 0 ? (
                <div className="h-full space-y-4 overflow-y-auto p-4 sm:p-6">
                  {previewUrls.map((pageUrl, index) => (
                    <figure key={pageUrl} className="mx-auto max-w-3xl space-y-2 text-center">
                      <figcaption className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Trang {index + 1} / {previewUrls.length}
                      </figcaption>
                      <img
                        src={pageUrl}
                        alt={`Giấy tờ xác minh trang ${index + 1}`}
                        className="mx-auto h-auto max-w-full rounded-xl border border-white/10 object-contain shadow-lg"
                      />
                    </figure>
                  ))}
                </div>
              ) : isPdf ? (
                <iframe
                  src={publisher.verificationDocumentUrl}
                  title="Giấy tờ xác minh Publisher"
                  className="h-full w-full border-0"
                />
              ) : (
                <div className="h-full overflow-auto p-4">
                  <img
                    src={publisher.verificationDocumentUrl}
                    alt="Giấy tờ xác minh Publisher"
                    className="mx-auto max-h-full max-w-full rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default PublisherStatus
