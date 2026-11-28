import { useEffect, useState } from 'react'
import { Building2, CheckCircle2, ExternalLink, FileText, X, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PendingPublisher } from '@/features/admin/types/admin'
import { adminService } from '@/features/admin/api/admin.service'

interface PendingPublisherReviewListProps {
  publishers: PendingPublisher[]
  isPending: boolean
  onApprove: (publisher: PendingPublisher) => void
  onReject: (publisher: PendingPublisher) => void
}

export function PendingPublisherReviewList({
  publishers,
  isPending,
  onApprove,
  onReject,
}: PendingPublisherReviewListProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const [previewType, setPreviewType] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')

  const openDocument = async (publisher: PendingPublisher) => {
    setPreviewError('')
    setPreviewLoading(true)
    try {
      const response = await adminService.getPublisherDocument(publisher.id)
      setPreviewType(response.data.type)
      setPreviewUrl(response.data.url)
      setPreviewUrls(response.data.previewUrls ?? [])
    } catch {
      setPreviewUrl(null)
      setPreviewUrls([])
      setPreviewType('')
      setPreviewError('Không thể tải tài liệu xác minh. Vui lòng thử lại.')
    } finally {
      setPreviewLoading(false)
    }
  }

  useEffect(() => {
    if (!previewUrl) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewUrl(null)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [previewUrl])

  if (publishers.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#161e29]/40 p-12 text-center text-slate-400 backdrop-blur-xl">
        <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-500" />
        <p className="text-sm font-semibold text-slate-200">
          Không có hồ sơ Publisher nào đang chờ duyệt
        </p>
        <p className="mt-1 text-xs text-slate-500">Tất cả hồ sơ đã được xử lý xong</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {publishers.map((publisher) => (
        <div
          key={publisher.id}
          className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#161e29]/90 p-5 shadow-lg backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{publisher.organizationName}</h3>
                <p className="text-xs text-slate-400">
                  Tài khoản:{' '}
                  {publisher.user
                    ? `${publisher.user.username} (${publisher.user.email})`
                    : publisher.userId}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              {publisher.contactEmail && <span>Email: {publisher.contactEmail}</span>}
              {publisher.taxId && <span>MST: {publisher.taxId}</span>}
              {publisher.websiteUrl && <span>Website: {publisher.websiteUrl}</span>}
            </div>

            {publisher.verificationDocumentUrl ? (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void openDocument(publisher)}
                  disabled={previewLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-950/40 px-3 py-1 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-900/50"
                >
                  <ExternalLink className="h-3 w-3" />
                  {previewLoading ? 'Đang tải tài liệu...' : 'Xem tài liệu xác minh'}
                </button>
              </div>
            ) : (
              <p className="text-xs font-semibold text-rose-400">Chưa nộp tài liệu xác minh</p>
            )}

            {previewError && (
              <p className="pt-2 text-xs font-semibold text-rose-400" role="alert">
                {previewError}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 pt-2 sm:pt-0">
            <Button
              size="sm"
              disabled={isPending}
              onClick={() => onApprove(publisher)}
              className="rounded-xl bg-emerald-500 font-bold text-slate-950 hover:bg-emerald-400"
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Duyệt Publisher
            </Button>

            <Button
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => onReject(publisher)}
              className="rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10"
            >
              <XCircle className="mr-1.5 h-4 w-4" /> Từ chối
            </Button>
          </div>
        </div>
      ))}

      {previewUrl && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewUrl(null)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Tài liệu xác minh Publisher"
            className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111827] shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileText className="h-4 w-4 text-sky-300" />
                Tài liệu xác minh Publisher
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null)
                  setPreviewUrls([])
                  setPreviewType('')
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                aria-label="Đóng tài liệu"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="min-h-0 flex-1 bg-slate-950">
              {previewUrls.length > 0 ? (
                <div className="h-full space-y-4 overflow-y-auto p-4 sm:p-6">
                  {previewUrls.map((pageUrl, index) => (
                    <figure
                      key={pageUrl}
                      className="mx-auto max-w-3xl space-y-2 text-center"
                    >
                      <figcaption className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Trang {index + 1} / {previewUrls.length}
                      </figcaption>
                      <img
                        src={pageUrl}
                        alt={`Tài liệu xác minh trang ${index + 1}`}
                        loading="lazy"
                        className="mx-auto h-auto max-w-full rounded-xl border border-white/10 object-contain shadow-lg"
                      />
                    </figure>
                  ))}
                </div>
              ) : previewType.includes('pdf') ? (
                <iframe
                  src={previewUrl}
                  title="Tài liệu xác minh Publisher"
                  className="h-full w-full border-0"
                />
              ) : (
                <div className="h-full overflow-auto p-4">
                  <img
                    src={previewUrl}
                    alt="Tài liệu xác minh Publisher"
                    className="mx-auto max-h-full max-w-full rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
