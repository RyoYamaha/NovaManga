import { isAxiosError } from 'axios'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppDialog } from '@/components/common/app-dialog-context'
import { authorService } from '@/features/creator/api/author.service'
import { publisherService } from '@/features/creator/api/publisher.service'

interface DeleteStoryButtonProps {
  contentId: string
  title: string
  role: 'author' | 'publisher'
}

function getErrorMessage(error: unknown) {
  if (isAxiosError(error)) {
    const message = error.response?.data?.message
    if (Array.isArray(message)) return message.join(', ')
    if (typeof message === 'string') return message
  }
  return 'Không thể ẩn truyện. Vui lòng thử lại sau.'
}

export function DeleteStoryButton({ contentId, title, role }: DeleteStoryButtonProps) {
  const { alert, confirm } = useAppDialog()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () =>
      role === 'publisher'
        ? publisherService.deleteContent(contentId)
        : authorService.deleteContent(contentId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [role === 'publisher' ? 'publisher-contents' : 'author-contents'] }),
        queryClient.invalidateQueries({ queryKey: ['content', contentId] }),
        queryClient.invalidateQueries({ queryKey: ['contents'] }),
      ])
    },
  })

  const handleHide = async () => {
    const confirmed = await confirm({
      title: 'Ẩn truyện khỏi danh mục?',
      description: `Truyện "${title}" sẽ không còn hiển thị công khai; độc giả, kể cả người đã mua, tạm thời không thể đọc. Truyện, chapter và lịch sử giao dịch vẫn được giữ. Admin có thể phê duyệt lại để hiển thị.`,
      confirmLabel: 'Ẩn truyện',
    })
    if (!confirmed) return

    try {
      await mutation.mutateAsync()
    } catch (error) {
      await alert({
        title: 'Không thể ẩn truyện',
        description: getErrorMessage(error),
      })
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="rounded-xl"
      disabled={mutation.isPending}
      onClick={() => void handleHide()}
      aria-label={`Ẩn truyện ${title}`}
    >
      <EyeOff className="mr-1.5 h-3.5 w-3.5" />
      {mutation.isPending ? 'Đang ẩn...' : 'Ẩn truyện'}
    </Button>
  )
}
