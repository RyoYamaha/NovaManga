import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  ArrowRight,
  Building2,
  Clock3,
  FileText,
  Flag,
  ListChecks,
  MessageSquare,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { adminService } from '@/features/admin/api/admin.service'
import { reportService, type Report } from '@/services/report.service'
import { ticketService } from '@/services/ticket.service'

const targetTypeLabels: Record<Report['targetType'], string> = {
  Content: 'truyện',
  Chapter: 'chapter',
  Comment: 'bình luận',
  User: 'người dùng',
}

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

export function AdminDashboard() {
  const [today] = useState(() => new Date())

  const queueQuery = useQuery({
    queryKey: ['admin-review-queue'],
    queryFn: adminService.getReviewQueue,
  })
  const chaptersQuery = useQuery({
    queryKey: ['admin-pending-chapters'],
    queryFn: adminService.getPendingChapters,
  })
  const reportsQuery = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => (await reportService.getAllReports()).data,
  })
  const ticketsQuery = useQuery({
    queryKey: ['admin-tickets'],
    queryFn: async () => (await ticketService.getAllTickets()).data,
  })

  const reports = reportsQuery.data ?? []
  const tickets = ticketsQuery.data ?? []
  const pendingContentCount = queueQuery.data?.pendingContent.length ?? 0
  const pendingPublisherCount = queueQuery.data?.pendingPublisher.length ?? 0
  const pendingChapterCount = chaptersQuery.data?.length ?? 0
  const pendingReports = reports.filter((report) => report.status === 'Pending')
  const openTickets = tickets.filter((ticket) => ticket.status === 'Open')
  const recentReports = [...pendingReports]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 4)
  const recentTickets = [...openTickets]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 4)

  const quickStats = [
    {
      label: 'Truyện chờ duyệt',
      count: pendingContentCount,
      icon: FileText,
      href: '/admin/content/unpublished',
      tone: 'amber',
      loading: queueQuery.isLoading,
      error: queueQuery.isError,
      hint: 'Tác phẩm mới gửi',
    },
    {
      label: 'Chapter chờ duyệt',
      count: pendingChapterCount,
      icon: ListChecks,
      href: '/admin/chapters/pending',
      tone: 'violet',
      loading: chaptersQuery.isLoading,
      error: chaptersQuery.isError,
      hint: 'Nội dung chương',
    },
    {
      label: 'Publisher chờ xác minh',
      count: pendingPublisherCount,
      icon: Building2,
      href: '/admin/content/unpublished?tab=publisher',
      tone: 'sky',
      loading: queueQuery.isLoading,
      error: queueQuery.isError,
      hint: 'Hồ sơ đối tác',
    },
    {
      label: 'Báo cáo cần xử lý',
      count: pendingReports.length,
      icon: Flag,
      href: '/admin/reports',
      tone: 'rose',
      loading: reportsQuery.isLoading,
      error: reportsQuery.isError,
      hint: 'An toàn cộng đồng',
    },
    {
      label: 'Yêu cầu hỗ trợ mở',
      count: openTickets.length,
      icon: MessageSquare,
      href: '/admin/tickets',
      tone: 'blue',
      loading: ticketsQuery.isLoading,
      error: ticketsQuery.isError,
      hint: 'Đang chờ phản hồi',
    },
  ] as const

  return (
    <div className="mx-auto max-w-7xl space-y-7 pb-10">
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#18263a] via-[#131b26] to-[#111722] p-6 shadow-lg sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              Admin workspace
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              Tổng quan quản trị
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Theo dõi các hàng đợi kiểm duyệt, báo cáo cộng đồng và yêu cầu hỗ trợ đang cần xử lý.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
            <Clock3 className="h-5 w-5 shrink-0 text-primary" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Hôm nay</p>
              <p className="mt-0.5 text-sm font-semibold capitalize text-slate-200">
                {today.toLocaleDateString('vi-VN', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>
        </div>
      </header>

      <section aria-labelledby="admin-queue-heading" className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="admin-queue-heading" className="text-lg font-bold text-white">
              Hàng đợi cần chú ý
            </h2>
            <p className="text-xs text-muted-foreground">
              Số liệu lấy trực tiếp từ các mục đang chờ xử lý.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              void queueQuery.refetch()
              void chaptersQuery.refetch()
              void reportsQuery.refetch()
              void ticketsQuery.refetch()
            }}
            className="w-fit text-muted-foreground"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${
                queueQuery.isFetching ||
                chaptersQuery.isFetching ||
                reportsQuery.isFetching ||
                ticketsQuery.isFetching
                  ? 'animate-spin'
                  : ''
              }`}
            />
            Làm mới
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {quickStats.map((item) => {
            const Icon = item.icon
            const toneClasses = {
              amber: 'border-amber-500/20 bg-amber-500/[0.06] text-amber-300',
              violet: 'border-violet-500/20 bg-violet-500/[0.06] text-violet-300',
              sky: 'border-sky-500/20 bg-sky-500/[0.06] text-sky-300',
              rose: 'border-rose-500/20 bg-rose-500/[0.06] text-rose-300',
              blue: 'border-blue-500/20 bg-blue-500/[0.06] text-blue-300',
            }[item.tone]

            return (
              <Link
                key={item.label}
                to={item.href}
                className="group rounded-2xl border border-white/10 bg-[#131b26] p-4 transition-all hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#172231] hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${toneClasses}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 text-slate-600 transition-all group-hover:translate-x-0.5 group-hover:text-white" />
                </div>
                <p className="mt-4 text-3xl font-black tabular-nums text-white">
                  {item.loading ? '…' : item.error ? '—' : item.count}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-200">{item.label}</p>
                <p className="mt-1 text-[11px] text-slate-500">{item.error ? 'Không tải được số liệu' : item.hint}</p>
              </Link>
            )
          })}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section
          aria-labelledby="pending-reports-heading"
          className="overflow-hidden rounded-2xl border border-white/10 bg-[#131b26]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-300">
                <Flag className="h-4 w-4" />
              </div>
              <div>
                <h2 id="pending-reports-heading" className="text-sm font-bold text-white">
                  Báo cáo cần xử lý
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {reportsQuery.isError ? 'Không tải được danh sách' : `${pendingReports.length} báo cáo đang chờ`}
                </p>
              </div>
            </div>
            <Link to="/admin/reports" className="shrink-0 text-xs font-semibold text-primary hover:underline">
              Xem tất cả
            </Link>
          </div>

          <div className="divide-y divide-white/5">
            {reportsQuery.isLoading && (
              <p className="px-5 py-8 text-center text-xs text-muted-foreground">Đang tải báo cáo...</p>
            )}
            {reportsQuery.isError && (
              <div className="flex items-center justify-between gap-3 px-5 py-5">
                <p className="text-xs text-destructive">Không thể tải báo cáo đang chờ.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void reportsQuery.refetch()}>
                  Thử lại
                </Button>
              </div>
            )}
            {!reportsQuery.isLoading && !reportsQuery.isError && recentReports.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-muted-foreground">
                Không có báo cáo nào đang chờ xử lý.
              </p>
            )}
            {!reportsQuery.isLoading &&
              !reportsQuery.isError &&
              recentReports.map((report) => (
                <Link
                  key={report.id}
                  to="/admin/reports"
                  className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-400" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="text-xs font-semibold text-slate-200">
                        {report.reporter?.username ?? 'Người dùng'} báo cáo {targetTypeLabels[report.targetType]}
                      </span>
                      <span className="text-[10px] text-slate-500">{formatDateTime(report.createdAt)}</span>
                    </span>
                    <span className="mt-1 block truncate text-[11px] text-slate-400">{report.reason}</span>
                  </span>
                </Link>
              ))}
          </div>
        </section>

        <section
          aria-labelledby="open-tickets-heading"
          className="overflow-hidden rounded-2xl border border-white/10 bg-[#131b26]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-300">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div>
                <h2 id="open-tickets-heading" className="text-sm font-bold text-white">
                  Hỗ trợ đang chờ phản hồi
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {ticketsQuery.isError ? 'Không tải được danh sách' : `${openTickets.length} yêu cầu đang mở`}
                </p>
              </div>
            </div>
            <Link to="/admin/tickets" className="shrink-0 text-xs font-semibold text-primary hover:underline">
              Mở hộp thư
            </Link>
          </div>

          <div className="divide-y divide-white/5">
            {ticketsQuery.isLoading && (
              <p className="px-5 py-8 text-center text-xs text-muted-foreground">Đang tải yêu cầu hỗ trợ...</p>
            )}
            {ticketsQuery.isError && (
              <div className="flex items-center justify-between gap-3 px-5 py-5">
                <p className="text-xs text-destructive">Không thể tải yêu cầu hỗ trợ.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void ticketsQuery.refetch()}>
                  Thử lại
                </Button>
              </div>
            )}
            {!ticketsQuery.isLoading && !ticketsQuery.isError && recentTickets.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-muted-foreground">
                Không có yêu cầu nào đang chờ phản hồi.
              </p>
            )}
            {!ticketsQuery.isLoading &&
              !ticketsQuery.isError &&
              recentTickets.map((ticket) => (
                <Link
                  key={ticket.id}
                  to="/admin/tickets"
                  className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="truncate text-xs font-semibold text-slate-200">{ticket.subject}</span>
                      <span className="text-[10px] text-slate-500">{formatDateTime(ticket.updatedAt)}</span>
                    </span>
                    <span className="mt-1 block truncate text-[11px] text-slate-400">
                      {ticket.user?.username ?? 'Người dùng'} · Chờ Admin phản hồi
                    </span>
                  </span>
                </Link>
              ))}
          </div>
        </section>
      </div>
    </div>
  )
}

export default AdminDashboard
