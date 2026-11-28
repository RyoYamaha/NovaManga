import { useState } from 'react'
import { Link } from 'react-router'
import { isAxiosError } from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, Languages, LoaderCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { publisherService } from '@/features/creator/api/publisher.service'

export function PublisherTranslations() {
  const queryClient = useQueryClient()
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const translationsQuery = useQuery({
    queryKey: ['publisher-translations'],
    queryFn: publisherService.getMyTranslations,
  })
  const visibilityMutation = useMutation({
    mutationFn: ({
      contentId,
      translationId,
      hidden,
      reason,
    }: {
      contentId: string
      translationId: string
      hidden: boolean
      reason?: string
    }) => publisherService.setTranslationVisibility(contentId, translationId, hidden, reason),
    onSuccess: async (_result, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['publisher-translations'] }),
        queryClient.invalidateQueries({ queryKey: ['publisher-translations', variables.contentId] }),
        queryClient.invalidateQueries({ queryKey: ['publisher-dashboard'] }),
      ])
    },
  })

  const translations = translationsQuery.data ?? []
  const mutationErrorMessage = isAxiosError<{ message?: string | string[] }>(visibilityMutation.error)
    ? visibilityMutation.error.response?.data?.message
    : undefined

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Languages className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white sm:text-3xl">Quản lý bản dịch cộng đồng</h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Theo dõi các bản dịch do người dùng đăng tải dựa trên tác phẩm bản quyền của bạn.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => translationsQuery.refetch()}
          className="rounded-xl border-white/10"
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${translationsQuery.isFetching ? 'animate-spin' : ''}`} />
          Làm mới
        </Button>
      </div>

      {translationsQuery.isLoading && (
        <p className="py-12 text-center text-sm text-muted-foreground">Đang tải danh sách bản dịch...</p>
      )}

      {translationsQuery.isError && (
        <div className="space-y-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-8 text-center">
          <p className="text-sm font-semibold text-destructive">Không thể tải danh sách bản dịch.</p>
          <Button size="sm" variant="outline" onClick={() => translationsQuery.refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      {!translationsQuery.isLoading && !translationsQuery.isError && translations.length === 0 && (
        <div className="space-y-3 rounded-2xl border border-dashed border-white/10 bg-[#131b26]/50 py-14 text-center text-muted-foreground">
          <Languages className="mx-auto h-12 w-12 text-muted-foreground/30" />
          <p className="text-base font-semibold text-white">Chưa có bản dịch cộng đồng</p>
          <p className="mx-auto max-w-md text-xs">
            Bản dịch do người dùng đăng tải cho các tác phẩm của bạn sẽ hiển thị tại đây.
          </p>
        </div>
      )}

      {translations.length > 0 && (
        <div className="space-y-3">
          {translations.map((translation) => {
            const parentContent = translation.parentContent
            const canChangeVisibility = translation.publicationStatus === 'Published'
            const isUpdating = visibilityMutation.isPending &&
              visibilityMutation.variables?.translationId === translation.id

            return (
              <article
                key={translation.id}
                className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#131b26] p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <Link
                    to={`/content/${translation.id}`}
                    className="font-bold text-white transition-colors hover:text-primary"
                  >
                    {translation.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {translation.type} · Tác giả: {translation.uploader.username} · {translation._count.chapters} chương
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Truyện gốc:{' '}
                    {parentContent ? (
                      <Link
                        to={`/content/${parentContent.id}`}
                        className="text-sky-300 hover:underline"
                      >
                        {parentContent.title}
                      </Link>
                    ) : (
                      'Không xác định'
                    )}
                  </p>
                  <p className={`text-xs ${
                    !canChangeVisibility
                      ? 'text-slate-400'
                      : translation.publisherHidden
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}>
                    {!canChangeVisibility
                      ? `Chưa hiển thị với độc giả · Trạng thái: ${translation.publicationStatus}`
                      : translation.publisherHidden
                        ? 'Đang ẩn với độc giả'
                        : 'Đang hiển thị với độc giả'}
                  </p>
                  {translation.publisherHiddenReason && (
                    <p className="text-xs text-muted-foreground">
                      Lý do ẩn: {translation.publisherHiddenReason}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:w-64">
                  {canChangeVisibility && !translation.publisherHidden && (
                    <Input
                      aria-label={`Lý do ẩn bản dịch ${translation.title} (không bắt buộc)`}
                      value={reasons[translation.id] ?? ''}
                      onChange={(event) =>
                        setReasons((current) => ({ ...current, [translation.id]: event.target.value }))
                      }
                      placeholder="Lý do ẩn (không bắt buộc)"
                      maxLength={1000}
                    />
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canChangeVisibility || visibilityMutation.isPending || !parentContent}
                    onClick={() => {
                      if (!parentContent) return
                      visibilityMutation.mutate({
                        contentId: parentContent.id,
                        translationId: translation.id,
                        hidden: !translation.publisherHidden,
                        reason: reasons[translation.id],
                      })
                    }}
                  >
                    {isUpdating ? (
                      <LoaderCircle className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : translation.publisherHidden ? (
                      <Eye className="mr-1.5 h-4 w-4" />
                    ) : (
                      <EyeOff className="mr-1.5 h-4 w-4" />
                    )}
                    {translation.publisherHidden ? 'Hiện lại' : 'Ẩn bản dịch'}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {visibilityMutation.isError && (
        <p className="text-sm text-destructive" role="alert">
          {Array.isArray(mutationErrorMessage)
            ? mutationErrorMessage.join(', ')
            : mutationErrorMessage || 'Không thể cập nhật trạng thái bản dịch. Vui lòng thử lại.'}
        </p>
      )}
    </div>
  )
}

export default PublisherTranslations
