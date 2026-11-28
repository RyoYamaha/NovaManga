import { useQuery } from '@tanstack/react-query'
import { contentService } from '@/services/content.service'




export function useChapterNav(contentId?: string, chapterId?: string) {

  const { data: content, isLoading, isError } = useQuery({
    queryKey: ['content', contentId],
    enabled: !!contentId,
    queryFn: async () => (await contentService.getDetail(contentId!)).data,
  })


  const chapters = (content?.chapters ?? [])
    .filter((c) => c.moderationStatus === 'Published')
    .sort((a, b) => a.number - b.number)


  const index = chapters.findIndex((c) => c.id === chapterId)
  const found = index >= 0


  return {
    content,
    isLoading,
    isError,
    chapters,
    chapter: found ? chapters[index] : undefined,
    prev: found ? chapters[index - 1] : undefined, // Nếu index = 0 (chương 1) thì prev sẽ là undefined (ẩn nút)
    next: found ? chapters[index + 1] : undefined,
  }
}
