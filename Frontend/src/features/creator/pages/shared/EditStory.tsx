import { useState, useEffect } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { isAxiosError } from 'axios'

import { authorService } from '@/features/creator/api/author.service'
import { publisherService } from '@/features/creator/api/publisher.service'
import { contentService } from '@/services/content.service'
import { chapterService } from '@/services/chapter.service'
import { financeService } from '@/services/finance.service'
import type { ContentType } from '@/types/content'
import { Button } from '@/components/ui/button'
import { useAppDialog } from '@/components/common/app-dialog-context'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TagInput } from '@/components/ui/tag-input'
import { ContentPricingFields } from '@/components/content/ContentPricingFields'
import { PaidContentPayoutNotice } from '@/components/content/PaidContentPayoutNotice'
import { Clock, ArrowLeft } from 'lucide-react'
import { StoryChapterManagement } from '@/features/creator/components/StoryChapterManagement'

const schema = z.object({
  title: z.string().trim().min(1, 'Nhập tên truyện').max(255, 'Tối đa 255 ký tự'),
  synopsis: z.string().trim().optional(),
  pricingType: z.enum(['free', 'paid']),
  purchaseMode: z.enum(['whole', 'chapter_pack']),
  priceCoins: z.number().int().min(0, 'Giá không được âm'),
  freeChapters: z.number().int().min(0, 'Số chương đọc thử không được âm'),
  allowCommunityTranslation: z.boolean(),
  genreIds: z.array(z.string()).optional(),
  tagIds: z.array(z.string()).optional(),
}).refine(
  (values) => values.pricingType === 'free' || values.priceCoins >= 1,
  { path: ['priceCoins'], message: 'Giá phải từ 1 coin trở lên' },
)
type FormValues = z.infer<typeof schema>

interface Props {
  role?: 'author' | 'publisher'
}

/**
 * Unified Story Editor for Manga and Novels across Authors and Publishers.
 * Consolidates metadata editing, cover upload, pricing settings, and chapter management.
 */
export function SharedEditStory({ role }: Props) {
  const { alert, confirm } = useAppDialog()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()

  const isPublisher = role ? role === 'publisher' : location.pathname.startsWith('/publisher')
  const basePath = isPublisher ? '/publisher' : '/author'

  const [serverError, setServerError] = useState<string | null>(null)
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [currentCoverUrl, setCurrentCoverUrl] = useState<string>('')
  const [saveSuccess, setSaveSuccess] = useState(false)

  const { data: contentData, isLoading } = useQuery({
    queryKey: ['content', id],
    queryFn: async () => (await contentService.getDetail(id!)).data,
    enabled: !!id,
  })

  const { data: genres = [] } = useQuery({
    queryKey: ['genres'],
    queryFn: async () => (await contentService.getGenres()).data,
  })

  const { data: tags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: async () => (await contentService.getTags()).data,
  })

  const {
    register,
    setValue,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ 
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      synopsis: '',
      pricingType: 'free',
      purchaseMode: 'whole',
      priceCoins: 50,
      freeChapters: 3,
      allowCommunityTranslation: false,
      genreIds: [],
      tagIds: [],
    }
  })

  const pricingType = useWatch({ control, name: 'pricingType' })
  const purchaseMode = useWatch({ control, name: 'purchaseMode' })
  const priceCoins = useWatch({ control, name: 'priceCoins' })
  const freeChapters = useWatch({ control, name: 'freeChapters' })
  const allowCommunityTranslation = useWatch({
    control,
    name: 'allowCommunityTranslation',
  })
  const requiresPayoutProfile = Boolean(
    contentData &&
      contentData.ownershipTier === 'Original' &&
      contentData.pricingType !== 'paid' &&
      pricingType === 'paid',
  )
  const payoutProfileQuery = useQuery({
    queryKey: ['payout', 'profile'],
    queryFn: async () => (await financeService.getPayoutProfile()).data,
    enabled: requiresPayoutProfile,
  })
  const payoutProfile = payoutProfileQuery.data?.profile
  const hasPayoutProfile = Boolean(
    payoutProfile?.bankName.trim() &&
      payoutProfile.bankBin.trim() &&
      payoutProfile.bankAccountNumber.trim() &&
      payoutProfile.bankAccountName.trim(),
  )

  useEffect(() => {
    if (contentData) {
      // oxlint-disable-next-line react/set-state-in-effect -- Populate the editable form after the content query resolves.
      reset({
        title: contentData.title,
        synopsis: contentData.synopsis || '',
        pricingType: contentData.pricingType,
        purchaseMode: contentData.purchaseMode ?? 'whole',
        priceCoins: contentData.priceCoins || 50,
        freeChapters: contentData.freeChapters,
        allowCommunityTranslation: contentData.allowCommunityTranslation || false,
        genreIds: contentData.genres?.map((g: any) => g.genre.name) || [],
        tagIds: contentData.tags?.map((t: any) => t.tag.name) || [],
      })
      // oxlint-disable-next-line react/set-state-in-effect -- Keep the displayed cover aligned with the loaded content.
      setCurrentCoverUrl(contentData.coverImageUrl || '')
    }
  }, [contentData, reset])

  const mutation = useMutation({
    mutationFn: async (v: FormValues) => {
      let finalCoverUrl = currentCoverUrl
      if (coverFile) {
        const res = isPublisher
          ? await publisherService.uploadCover(coverFile)
          : await authorService.uploadCover(coverFile)
        finalCoverUrl = res.url
      }
      
      const updateDto = {
        title: v.title,
        synopsis: v.synopsis || undefined,
        pricingType:
          contentData?.ownershipTier === 'FanTranslation'
            ? 'free'
            : v.pricingType,
        purchaseMode:
          contentData?.ownershipTier === 'FanTranslation' ||
          v.pricingType === 'free'
            ? 'whole'
            : v.purchaseMode,
        priceCoins:
          contentData?.ownershipTier === 'FanTranslation' ||
          v.pricingType === 'free'
            ? 0
            : v.priceCoins,
        freeChapters:
          contentData?.ownershipTier === 'FanTranslation' ? 0 : v.freeChapters,
        allowCommunityTranslation: isPublisher
          ? v.pricingType === 'free' && v.allowCommunityTranslation
          : false,
        coverImageUrl: finalCoverUrl || undefined,
        genreIds: v.genreIds && v.genreIds.length > 0 ? v.genreIds : undefined,
        tagIds: v.tagIds && v.tagIds.length > 0 ? v.tagIds : undefined,
      }

      return isPublisher
        ? publisherService.updateContent(id!, updateDto)
        : authorService.updateContent(id!, updateDto)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['content', id] })
      queryClient.invalidateQueries({ queryKey: ['author-contents'] })
      queryClient.invalidateQueries({ queryKey: ['contents'] })
      setSaveSuccess(true)
    },
    onError: (error: unknown) => {
      const responseMessage =
        isAxiosError(error) && typeof error.response?.data?.message === 'string'
          ? error.response.data.message
          : undefined
      setServerError(
        responseMessage ||
          'Không thể cập nhật. Vui lòng kiểm tra lại quyền hoặc thử lại sau.',
      )
    },
  })

  const deleteChapterMutation = useMutation({
    mutationFn: ({
      chapterId,
      contentType,
    }: {
      chapterId: string
      contentType: ContentType
    }) => chapterService.deletePending(contentType, chapterId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['content', id] })
    },
  })

  const handleFormSubmit = async (values: FormValues) => {
    if (
      requiresPayoutProfile &&
      (!hasPayoutProfile || payoutProfileQuery.isLoading || payoutProfileQuery.isError)
    ) {
      setServerError(
        'Vui lòng hoàn tất thông tin tài khoản nhận tiền trước khi chuyển truyện sang trả phí.',
      )
      return
    }

    const nextPricingType =
      contentData?.ownershipTier === 'FanTranslation' ? 'free' : values.pricingType
    const nextPriceCoins = nextPricingType === 'free' ? 0 : values.priceCoins
    const nextPurchaseMode =
      nextPricingType === 'free' ? 'whole' : values.purchaseMode
    if (
      contentData &&
      (contentData.pricingType !== nextPricingType ||
        contentData.priceCoins !== nextPriceCoins ||
        (contentData.purchaseMode ?? 'whole') !== nextPurchaseMode)
    ) {
      const confirmed = await confirm({
        title: 'Xác nhận thay đổi giá truyện',
        description: `Thay đổi hình thức bán hoặc giá của "${contentData.title}"? Giá mới: ${nextPricingType === 'paid' ? `${nextPriceCoins} coin ${nextPurchaseMode === 'chapter_pack' ? 'mỗi gói 10 chương' : 'cho cả bộ'}` : 'miễn phí'}. Các giao dịch đã mua vẫn được giữ nguyên.`,
        confirmLabel: 'Thay đổi giá',
      })
      if (!confirmed) return
    }

    mutation.mutate(values)
  }

  const handleDeleteChapter = async (chapterId: string) => {
    const confirmed = await confirm({
      title: 'Xóa chương đang chờ duyệt?',
      description: 'Nội dung chương sẽ bị xóa và không thể khôi phục. Bạn có chắc chắn muốn tiếp tục?',
      confirmLabel: 'Xóa chương',
      tone: 'destructive',
    })
    if (!confirmed) return

    if (!contentData) {
      await alert({
        title: 'Không thể xóa chương',
        description: 'Không tải được thông tin truyện. Vui lòng thử lại.',
      })
      return
    }

    try {
      await deleteChapterMutation.mutateAsync({
        chapterId,
        contentType: contentData.type,
      })
    } catch (error) {
      const responseMessage =
        isAxiosError(error) && typeof error.response?.data?.message === 'string'
          ? error.response.data.message
          : undefined
      await alert({
        title: 'Không thể xóa chương',
        description: responseMessage || 'Đã xảy ra lỗi khi xóa chương. Vui lòng thử lại.',
      })
    }
  }

  if (isLoading) return <p className="text-sm text-muted-foreground p-4">Đang tải...</p>

  // Screen when save is successful
  if (saveSuccess) {
    return (
      <div className="mx-auto max-w-lg py-20 flex flex-col items-center gap-6 text-center">
        <div className="w-20 h-20 rounded-full bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center">
          <Clock className="w-10 h-10 text-amber-500" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold">Đã lưu thay đổi!</h2>
          <p className="text-muted-foreground text-sm leading-relaxed max-w-sm">
            Thông tin truyện đã được cập nhật và chuyển về trạng thái
            <span className="font-semibold text-amber-500"> Chờ duyệt</span>.
            Truyện sẽ tạm thời <span className="font-semibold">bị ẩn khỏi trang chính</span> cho đến khi Admin xem xét và duyệt lại.
          </p>
        </div>
        <div className="flex gap-3 flex-wrap justify-center">
          <Button variant="outline" className="rounded-xl" onClick={() => setSaveSuccess(false)}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Tiếp tục chỉnh sửa
          </Button>
          <Button className="rounded-xl font-bold" onClick={() => navigate(`${basePath}/dashboard`)}>
            Dashboard
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 p-4">
      <h1 className="text-2xl font-bold">Chỉnh sửa thông tin truyện</h1>
      
      <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="title">Tên truyện</Label>
          <Input id="title" {...register('title')} />
          {errors.title && <p className="text-xs text-red-600">{errors.title.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="synopsis">Giới thiệu</Label>
          <textarea
            id="synopsis"
            rows={5}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            {...register('synopsis')}
          />
        </div>

        <ContentPricingFields
          pricingType={pricingType}
          purchaseMode={purchaseMode}
          priceCoins={priceCoins}
          freeChapters={freeChapters}
          allowCommunityTranslation={allowCommunityTranslation}
          priceCoinsError={errors.priceCoins?.message}
          freeChaptersError={errors.freeChapters?.message}
          onPricingTypeChange={(value) =>
            setValue('pricingType', value, { shouldValidate: true })
          }
          onPurchaseModeChange={(value) =>
            setValue('purchaseMode', value, { shouldValidate: true })
          }
          onPriceCoinsChange={(value) =>
            setValue('priceCoins', value, { shouldValidate: true })
          }
          onFreeChaptersChange={(value) =>
            setValue('freeChapters', value, { shouldValidate: true })
          }
          onAllowCommunityTranslationChange={(value) =>
            setValue('allowCommunityTranslation', value, {
              shouldValidate: true,
            })
          }
          showPricing={
            contentData?.ownershipTier === 'Original' ||
            (isPublisher && contentData?.ownershipTier === 'Licensed')
          }
          showCommunityTranslation={
            isPublisher && contentData?.ownershipTier === 'Licensed'
          }
        />
        {requiresPayoutProfile && (
          <PaidContentPayoutNotice
            isLoading={payoutProfileQuery.isLoading}
            isError={payoutProfileQuery.isError}
            isConfigured={hasPayoutProfile}
          />
        )}

        <div className="space-y-6 pt-4 border-t border-border/50">
          <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase">Genre & Tags</h3>
          
          <div className="space-y-1.5">
            <Label>Genre <span className="text-destructive">*</span></Label>
            <Controller
              control={control}
              name="genreIds"
              render={({ field }) => (
                <TagInput
                  value={field.value || []}
                  onChange={field.onChange}
                  addLabel="Add Genre"
                  placeholder="Type genre and press Enter"
                  suggestions={genres.map(g => g.name)}
                />
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Tags</Label>
            <Controller
              control={control}
              name="tagIds"
              render={({ field }) => (
                <TagInput
                  value={field.value || []}
                  onChange={field.onChange}
                  addLabel="Add Tag"
                  placeholder="Type tag and press Enter"
                  suggestions={tags.map(t => t.name)}
                />
              )}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="coverImage">Ảnh bìa mới (tuỳ chọn)</Label>
          {currentCoverUrl && !coverFile && (
            <div className="mb-2">
              <img src={currentCoverUrl} alt="Cover" className="h-32 w-24 object-cover rounded-md" />
            </div>
          )}
          <Input 
            id="coverImage" 
            type="file" 
            accept="image/*" 
            onChange={(e) => setCoverFile(e.target.files?.[0] || null)} 
          />
          {coverFile && <p className="text-xs text-muted-foreground">Đã chọn: {coverFile.name}</p>}
        </div>

        {serverError && <p className="text-sm text-red-600">{serverError}</p>}
        <div className="flex gap-2 pt-2">
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => navigate(`${basePath}/dashboard`)}>
            Về Dashboard
          </Button>
          <Button
            type="submit"
            className="rounded-xl font-bold"
            disabled={
              isSubmitting ||
              mutation.isPending ||
              (requiresPayoutProfile &&
                (payoutProfileQuery.isLoading ||
                  payoutProfileQuery.isError ||
                  !hasPayoutProfile))
            }
          >
            {isSubmitting || mutation.isPending ? 'Đang lưu...' : 'Lưu thông tin truyện'}
          </Button>
        </div>
      </form>

      {contentData && (
        <StoryChapterManagement
          contentId={id!}
          basePath={basePath}
          chapters={contentData.chapters}
          deletingChapterId={
            deleteChapterMutation.isPending
              ? deleteChapterMutation.variables?.chapterId
              : undefined
          }
          onDelete={handleDeleteChapter}
        />
      )}
    </div>
  )
}

export default SharedEditStory
