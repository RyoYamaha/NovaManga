import { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useParams, useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { contentService } from '@/services/content.service'
import { PaidChapterNotice } from '@/components/content/PaidChapterNotice'
import { CommentSection } from '@/components/comment/CommentSection'
import { useChapterNav } from '@/hooks/useChapterNav'
import { readingProgressService } from '@/services/reading-progress.service'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { ArrowLeft, ArrowRight, ImageOff, AlertTriangle, Settings2, Sparkles } from 'lucide-react'
import { ReportModal } from '@/components/shared/ReportModal'
import { ReaderModeSelector } from '../components/ReaderModeSelector'
import { NovelBookSpread } from '../components/novel/NovelBookSpread'
import { NovelScrollView } from '../components/novel/NovelScrollView'
import { ReaderSettingsPanel } from '../components/novel/ReaderSettingsPanel'
import { useReaderSettings } from '../hooks/useReaderSettings'
import { aiService } from '@/features/ai/api/ai.service'

function getChapterSummaryErrorMessage(error: unknown): string {
  if (isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message
    if (Array.isArray(message)) return message.join(', ')
    if (message) return message
  }
  return 'Không thể tóm tắt chapter. Vui lòng thử lại sau.'
}

export function ReadNovel() {
  const { id, chapterId } = useParams<{ id: string; chapterId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const nav = useChapterNav(id, chapterId)
  const [isReportModalOpen, setIsReportModalOpen] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const { settings, updateSetting, resetSettings } = useReaderSettings()
  const user = useAuthStore((state) => state.user)
  const [chapterSummary, setChapterSummary] = useState<{ chapterId: string; text: string } | null>(null)
  const [chapterSummaryError, setChapterSummaryError] = useState<{
    chapterId: string
    message: string
  } | null>(null)
  const [readerPosition, setReaderPosition] = useState({
    chapterId: '',
    pageIndex: -1,
    pageCount: 0,
  })
  const isPagedReadingMode =
    settings.readingMode === 'flip' || settings.readingMode === 'page'

  const hasReportedReaderPage =
    readerPosition.chapterId === chapterId && readerPosition.pageIndex >= 0
  const progressQueryKey = ['reading-progress', user?.id, id]
  const progress = useQuery({
    queryKey: progressQueryKey,
    enabled: !!user && !!id,
    queryFn: () => readingProgressService.getProgress(id!),
  })
  const savedPositionForChapter = progress.data?.lastChapterId === chapterId
  const savedPage = savedPositionForChapter
    ? progress.data?.lastPageNumber ?? 1
    : 1
  const markedChapters = useRef(new Set<string>())

  const handleReaderPageChange = useCallback((pageIndex: number, pageCount: number) => {
    setReaderPosition((current) =>
      current.chapterId === chapterId &&
      current.pageIndex === pageIndex &&
      current.pageCount === pageCount
        ? current
        : { chapterId: chapterId ?? '', pageIndex, pageCount },
    )
  }, [chapterId])

  // Text content query
  const body = useQuery({
    queryKey: ['novel-content', chapterId],
    enabled: !!chapterId,
    retry: (failureCount, error) =>
      !(isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) &&
      failureCount < 2,
    queryFn: async () => (await contentService.getNovelChapterText(chapterId!)).data,
  })

  const summarizeChapter = useMutation({
    mutationFn: async (selectedChapterId: string) =>
      (await aiService.summarizeChapter(selectedChapterId)).data,
    onSuccess: (result, selectedChapterId) => {
      setChapterSummary({ chapterId: selectedChapterId, text: result.summary })
      setChapterSummaryError(null)
    },
    onError: (error, selectedChapterId) => {
      setChapterSummaryError({
        chapterId: selectedChapterId,
        message: getChapterSummaryErrorMessage(error),
      })
    },
  })

  const savePosition = useMutation({
    mutationFn: (position: { contentId: string; chapterId: string; lastPageNumber: number }) =>
      readingProgressService.savePosition(position.contentId, position),
    onSuccess: (_result, position) => {
      queryClient.setQueryData(
        ['reading-progress', user?.id, position.contentId],
        (current: Awaited<ReturnType<typeof readingProgressService.getProgress>> | undefined) =>
          current
            ? {
                ...current,
                lastChapterId: position.chapterId,
                lastPageNumber: position.lastPageNumber,
              }
            : current,
      )
    },
  })
  const savePositionMutate = savePosition.mutate
  const pendingPosition = useRef<{ contentId: string; chapterId: string; lastPageNumber: number } | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flushPendingPosition = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const position = pendingPosition.current
    pendingPosition.current = null
    if (position) savePositionMutate(position)
  }, [savePositionMutate])
  const schedulePositionSave = useCallback((positionChapterId: string, lastPageNumber: number) => {
    if (!user || !id) return
    pendingPosition.current = { contentId: id, chapterId: positionChapterId, lastPageNumber }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flushPendingPosition, 500)
  }, [flushPendingPosition, id, user])

  useEffect(
    () => () => flushPendingPosition(),
    [chapterId, flushPendingPosition, settings.readingMode],
  )

  const markChapterRead = useMutation({
    mutationFn: ({
      contentId,
      chapterId: completedChapterId,
      lastPageNumber,
    }: {
      contentId: string
      chapterId: string
      lastPageNumber?: number
    }) =>
      readingProgressService.completeChapter(contentId, {
        chapterId: completedChapterId,
        lastPageNumber,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reading-progress'] }),
    onError: (_error, variables) => {
      markedChapters.current.delete(variables.chapterId)
    },
  })
  const completeChapter = markChapterRead.mutate
  const markCurrentChapterRead = useCallback(() => {
    const currentChapterId = nav.chapter?.id
    if (!user || !id || !currentChapterId || markedChapters.current.has(currentChapterId)) return
    markedChapters.current.add(currentChapterId)
    completeChapter({ contentId: id, chapterId: currentChapterId })
  }, [completeChapter, id, nav.chapter?.id, user])

  const refreshLockedChapter = async () => {
    await queryClient.invalidateQueries({ queryKey: ['novel-content', chapterId] })
  }

  useEffect(() => {
    const currentChapterId = nav.chapter?.id
    if (
      !isPagedReadingMode ||
      !user ||
      !id ||
      !currentChapterId ||
      readerPosition.chapterId !== currentChapterId ||
      body.data?.chapterId !== currentChapterId ||
      readerPosition.pageCount === 0 ||
      !hasReportedReaderPage ||
      readerPosition.pageIndex !== readerPosition.pageCount - 1 ||
      markedChapters.current.has(currentChapterId)
    ) return

    markedChapters.current.add(currentChapterId)
    completeChapter({
      contentId: id,
      chapterId: currentChapterId,
      lastPageNumber: readerPosition.pageIndex + 1,
    })
  }, [
    body.data,
    completeChapter,
    id,
    nav.chapter?.id,
    readerPosition,
    hasReportedReaderPage,
    user,
    isPagedReadingMode,
  ])

  useEffect(() => {
    if (
      !isPagedReadingMode ||
      !user ||
      !id ||
      !chapterId ||
      !progress.isSuccess ||
      !hasReportedReaderPage ||
      readerPosition.pageCount === 0
    ) return
    schedulePositionSave(chapterId, readerPosition.pageIndex + 1)
  }, [
    chapterId,
    hasReportedReaderPage,
    id,
    progress.isSuccess,
    readerPosition,
    schedulePositionSave,
    isPagedReadingMode,
    user,
  ])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [chapterId])

  if (
    nav.isLoading ||
    body.isLoading ||
    (!body.isError && body.data?.chapterId !== chapterId) ||
    (user && progress.isLoading)
  ) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p className="text-sm">Đang tải chương tiểu thuyết...</p>
      </div>
    )
  }

  if (
    body.isError &&
    isAxiosError(body.error) &&
    [401, 403].includes(body.error.response?.status ?? 0) &&
    id
  ) {
    return (
      <PaidChapterNotice
        contentId={id}
        contentTitle={nav.content?.title}
        priceCoins={nav.content?.priceCoins ?? 0}
        purchaseMode={nav.content?.purchaseMode}
        chapterNumber={nav.chapter?.number}
        onPurchaseSuccess={refreshLockedChapter}
      />
    )
  }

  if (nav.isError || body.isError || !id) {
    return <div className="p-12 text-center text-destructive">Không tải được chương này.</div>
  }

  if (!nav.chapter) {
    return <div className="p-12 text-center">Chương không tồn tại hoặc chưa được xuất bản.</div>
  }

  const currentChapterSummary =
    chapterSummary?.chapterId === chapterId ? chapterSummary : null
  const currentChapterSummaryError =
    chapterSummaryError?.chapterId === chapterId ? chapterSummaryError : null

  return (
    <div className="mx-auto grid min-h-[calc(100vh-7rem)] max-w-[1680px] grid-cols-1 items-start gap-6 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:px-5">
      <main className="flex min-w-0 flex-col gap-4">
        {/* Top Control Header */}
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#131b26] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-11 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-muted">
              {nav.content?.coverImageUrl ? (
                <img src={nav.content.coverImageUrl} alt={nav.content.title} className="h-full w-full object-cover" />
              ) : (
                <ImageOff className="h-4 w-4 m-auto text-muted-foreground/40" />
              )}
            </div>
            <div className="min-w-0">
              <Link to={`/content/${id}`} className="truncate font-bold text-base hover:text-primary transition-colors block">
                {nav.content?.title}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  Chương {nav.chapter.number} {nav.chapter.title && `- ${nav.chapter.title}`}
                </span>
                <button
                  onClick={() => setIsReportModalOpen(true)}
                  className="text-xs text-destructive hover:underline inline-flex items-center"
                >
                  <AlertTriangle className="mr-1 h-3 w-3" /> Báo cáo
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ReaderModeSelector
              mode={settings.readingMode}
              onChange={(mode) => updateSetting('readingMode', mode)}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSettings((visible) => !visible)}
              className="rounded-xl border-white/10"
              aria-label="Cài đặt giao diện đọc"
              aria-expanded={showSettings}
            >
              <Settings2 className="h-4 w-4" />
              <span className="ml-2 hidden sm:inline">Cài đặt</span>
            </Button>

            <div className="flex items-center gap-1">
              <Button
                onClick={() => nav.prev && navigate(`/content/${id}/read-novel/${nav.prev.id}`)}
                disabled={!nav.prev}
                variant="outline"
                size="sm"
                className="h-9 rounded-xl border-white/10 px-3 text-xs"
                aria-label="Đọc chương trước"
              >
                <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                <span className="hidden sm:inline">Trước</span>
              </Button>
              <Button
                onClick={() => nav.next && navigate(`/content/${id}/read-novel/${nav.next.id}`)}
                disabled={!nav.next}
                variant="outline"
                size="sm"
                className="h-9 rounded-xl border-white/10 px-3 text-xs"
                aria-label="Đọc chương tiếp theo"
              >
                <span className="hidden sm:inline">Sau</span>
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {user && (
          <div className="space-y-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={summarizeChapter.isPending || !body.data?.textBody?.trim()}
              onClick={() => {
                if (!chapterId) return
                setChapterSummary(null)
                setChapterSummaryError(null)
                summarizeChapter.mutate(chapterId)
              }}
              aria-busy={summarizeChapter.isPending}
            >
              <Sparkles className="mr-2 h-4 w-4" />
              {summarizeChapter.isPending ? 'Đang tóm tắt...' : 'Tóm tắt chapter bằng AI'}
            </Button>

            {currentChapterSummaryError && (
              <p role="alert" className="text-sm text-destructive">
                {currentChapterSummaryError.message}
              </p>
            )}

            {currentChapterSummary && (
              <section
                aria-live="polite"
                className="rounded-xl border border-primary/20 bg-primary/5 p-4"
              >
                <h2 className="mb-2 font-semibold text-primary">
                  Tóm tắt Chương {nav.chapter.number}
                  {nav.chapter.title ? `: ${nav.chapter.title}` : ''}
                </h2>
                <p className="whitespace-pre-wrap text-sm leading-7 text-foreground/90">
                  {currentChapterSummary.text}
                </p>
              </section>
            )}
          </div>
        )}

        {showSettings && (
          <ReaderSettingsPanel
            settings={settings}
            onUpdate={updateSetting}
            onReset={resetSettings}
          />
        )}

        {user && progress.isError && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            Không tải được tiến độ đọc; chương sẽ mở từ đầu.
            <button type="button" className="ml-2 underline" onClick={() => void progress.refetch()}>
              Thử tải lại
            </button>
          </div>
        )}
        {savePosition.isError && (
          <p role="alert" className="text-sm text-destructive">
            Không lưu được vị trí đọc hiện tại. Vị trí này có thể chưa đồng bộ với tài khoản.
          </p>
        )}

        <section className="min-w-0 overflow-hidden rounded-2xl">
          {settings.readingMode === 'scroll' ? (
            <NovelScrollView
              key={chapterId}
              bookTitle={nav.content?.title}
              chapterTitle={nav.chapter.title ?? undefined}
              chapterNumber={nav.chapter.number}
              text={body.data?.textBody ?? ''}
              fontSize={settings.fontSize}
              fontFamily={settings.fontFamily}
              theme={settings.theme}
              lineSpacing={settings.lineSpacing}
              contentWidth={settings.contentWidth}
              canPreviousChapter={!!nav.prev}
              canNextChapter={!!nav.next}
              onPreviousChapter={() => nav.prev && navigate(`/content/${id}/read-novel/${nav.prev.id}`)}
              onNextChapter={() => nav.next && navigate(`/content/${id}/read-novel/${nav.next.id}`)}
              onReachEnd={markCurrentChapterRead}
            />
          ) : (
            <NovelBookSpread
              key={chapterId}
              bookTitle={nav.content?.title}
              chapterTitle={nav.chapter.title ?? undefined}
              chapterNumber={nav.chapter.number}
              text={body.data?.textBody ?? ''}
              fontSize={settings.fontSize}
              fontFamily={settings.fontFamily}
              theme={settings.theme}
              lineSpacing={settings.lineSpacing}
              enableFlipAnimation={settings.readingMode === 'flip'}
              canPreviousChapter={!!nav.prev}
              canNextChapter={!!nav.next}
              onPageChange={handleReaderPageChange}
              initialPage={savedPositionForChapter ? savedPage : 1}
              onPreviousChapter={() => nav.prev && navigate(`/content/${id}/read-novel/${nav.prev.id}`)}
              onNextChapter={() => nav.next && navigate(`/content/${id}/read-novel/${nav.next.id}`)}
            />
          )}
        </section>
      </main>

      {/* RIGHT: COMMENT DISCUSSION SECTION */}
      {id && <CommentSection contentId={id} variant="sidebar" />}

      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        targetType="Chapter"
        targetId={chapterId!}
      />
    </div>
  )
}

export default ReadNovel
