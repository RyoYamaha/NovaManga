import { useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ChapterPage } from '@/types/chapter'

interface MangaScrollViewProps {
  pages: ChapterPage[]
  initialPage: number
  canPreviousChapter: boolean
  canNextChapter: boolean
  onPageChange: (pageIndex: number, pageCount: number) => void
  onPreviousChapter: () => void
  onNextChapter: () => void
}

export function MangaScrollView({
  pages,
  initialPage,
  canPreviousChapter,
  canNextChapter,
  onPageChange,
  onPreviousChapter,
  onNextChapter,
}: MangaScrollViewProps) {
  const pageRefs = useRef(new Map<number, HTMLImageElement>())

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visiblePage = entries
          .filter((entry) => entry.isIntersecting)
          .sort((first, second) => second.intersectionRatio - first.intersectionRatio)[0]
        const pageIndex = Number(visiblePage?.target.getAttribute('data-page-index'))
        if (Number.isSafeInteger(pageIndex) && pageIndex >= 0) {
          onPageChange(pageIndex, pages.length)
        }
      },
      { threshold: [0.25, 0.5, 0.75] },
    )

    pageRefs.current.forEach((page) => observer.observe(page))
    return () => observer.disconnect()
  }, [onPageChange, pages.length])

  useEffect(() => {
    const page = pageRefs.current.get(Math.max(0, Math.min(initialPage - 1, pages.length - 1)))
    page?.scrollIntoView({ block: 'start' })
  }, [initialPage, pages.length])

  return (
    <section className="rounded-2xl border border-white/10 bg-[#131b26] p-3 sm:p-5">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-2">
        {pages.map((page, index) => (
          <img
            key={page.id}
            ref={(element) => {
              if (element) pageRefs.current.set(index, element)
              else pageRefs.current.delete(index)
            }}
            src={page.imageUrl}
            alt={`Trang ${page.pageNumber}`}
            data-page-index={index}
            className="h-auto max-w-full rounded-lg shadow-lg"
            draggable={false}
          />
        ))}
      </div>

      <footer className="mx-auto mt-6 flex max-w-5xl items-center justify-between gap-3 border-t border-white/10 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onPreviousChapter}
          disabled={!canPreviousChapter}
          className="rounded-xl"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Chương trước
        </Button>
        <span className="text-xs text-muted-foreground">Cuộn dọc</span>
        <Button
          type="button"
          variant="outline"
          onClick={onNextChapter}
          disabled={!canNextChapter}
          className="rounded-xl"
        >
          Chương tiếp theo
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </footer>
    </section>
  )
}
