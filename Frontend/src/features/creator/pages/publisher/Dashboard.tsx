import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  Plus,
  BookOpen,
  ChartNoAxesCombined,
  Library,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react'
import { publisherService } from '@/features/creator/api/publisher.service'
import { Button } from '@/components/ui/button'

export function PublisherDashboard() {
  const { data: contents, isLoading } = useQuery({
    queryKey: ['publisher-contents'],
    queryFn: () => publisherService.getMyContents().then((res) => res.data),
  })

  const totalSeries = contents?.length || 0
  const publishedCount = contents?.filter((c) => c.publicationStatus === 'Published').length || 0
  const pendingCount = contents?.filter((c) => c.publicationStatus === 'PendingApproval').length || 0
  const rejectedCount = contents?.filter((c) => c.publicationStatus === 'Rejected').length || 0

  return (
    <div className="mx-auto max-w-5xl space-y-8">

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-white sm:text-3xl">Analytics Nhà Xuất Bản</h1>
            <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-xs font-bold text-amber-300">
              Licensed Partner
            </span>
          </div>
          <p className="text-xs text-muted-foreground sm:text-sm mt-1">
            Theo dõi danh mục tác phẩm có bản quyền, trạng thái xét duyệt và doanh thu của bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline" className="rounded-xl border-white/10">
            <Link to="/earnings">
              <ChartNoAxesCombined className="mr-1.5 h-4 w-4 text-primary" /> Payout & Doanh thu
            </Link>
          </Button>

          <Button asChild size="sm" variant="outline" className="rounded-xl border-white/10">
            <Link to="/publisher/catalog">
              <Library className="mr-1.5 h-4 w-4 text-sky-400" /> Quản lý danh mục
            </Link>
          </Button>

          <Button asChild size="sm" variant="outline" className="rounded-xl border-white/10">
            <Link to="/publisher/upload/manga">
              <BookOpen className="mr-1.5 h-4 w-4 text-primary" /> Đăng Manga
            </Link>
          </Button>

          <Button asChild size="sm" variant="outline" className="rounded-xl border-white/10">
            <Link to="/publisher/upload/novel">
              <BookOpen className="mr-1.5 h-4 w-4 text-primary" /> Đăng Novel
            </Link>
          </Button>

          <Button asChild size="sm" className="rounded-xl font-semibold shadow-md shadow-primary/20">
            <Link to="/publisher/create">
              <Plus className="mr-1.5 h-4 w-4" /> Xuất bản truyện mới
            </Link>
          </Button>
        </div>
      </div>


      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#131b26] p-5 shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground">Tổng số tác phẩm</p>
          <p className="mt-2 text-3xl font-black text-white">{isLoading ? '...' : totalSeries}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Manga & Novel bản quyền</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-400">Đang phát hành</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-3xl font-black text-emerald-400">{isLoading ? '...' : publishedCount}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Hoạt động bình thường</p>
        </div>

        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-amber-400">Đang chờ duyệt</p>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-3xl font-black text-amber-400">{isLoading ? '...' : pendingCount}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Trong hàng đợi admin</p>
        </div>

        <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-rose-400">Cần chỉnh sửa</p>
            <XCircle className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 text-3xl font-black text-rose-400">{isLoading ? '...' : rejectedCount}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Xem phản hồi admin</p>
        </div>
      </div>

    </div>
  )
}

export default PublisherDashboard
