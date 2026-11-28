import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CornerDownRight, Flag, MessageSquare, RefreshCw, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppDialog } from '@/components/common/app-dialog-context'
import { adminService, type AdminComment } from '@/features/admin/api/admin.service'

const PAGE_SIZE = 20
const EMPTY_COMMENTS: AdminComment[] = []

export function AdminComments() {
  const queryClient = useQueryClient()
  const { confirm } = useAppDialog()
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)

  const commentsQuery = useQuery({
    queryKey: ['admin-comments'],
    queryFn: adminService.getComments,
  })
  const comments = commentsQuery.data ?? EMPTY_COMMENTS

  const filteredComments = useMemo(() => {
    const query = searchText.trim().toLowerCase()
    if (!query) return comments
    return comments.filter((comment) =>
      [comment.body, comment.user.username, comment.content.title]
        .join(' ')
        .toLowerCase()
        .includes(query),
    )
  }, [comments, searchText])

  const totalPages = Math.max(1, Math.ceil(filteredComments.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pagedComments = filteredComments.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  const hideCommentMutation = useMutation({
    mutationFn: adminService.hideComment,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-comments'] }),
        queryClient.invalidateQueries({ queryKey: ['comments'] }),
      ])
    },
  })

  const handleDelete = async (commentId: string, username: string) => {
    const confirmed = await confirm({
      title: 'Xóa bình luận',
      description: `Ẩn bình luận của "${username}" khỏi cộng đồng? Dữ liệu vẫn được lưu trong hệ thống.`,
      confirmLabel: 'Xóa bình luận',
      tone: 'destructive',
    })
    if (confirmed) hideCommentMutation.mutate(commentId)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white sm:text-3xl">Quản lý bình luận</h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Xem và ẩn bình luận vi phạm khỏi cộng đồng.
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void commentsQuery.refetch()}
          className="rounded-xl border-white/10"
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${commentsQuery.isFetching ? 'animate-spin' : ''}`} />
          Làm mới
        </Button>
      </div>

      <div className="relative max-w-lg">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={searchText}
          onChange={(event) => {
            setSearchText(event.target.value)
            setPage(1)
          }}
          placeholder="Tìm theo nội dung, người dùng hoặc tên truyện..."
          aria-label="Tìm bình luận"
          className="w-full rounded-xl border border-white/10 bg-[#161e29] py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-slate-500 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
        />
      </div>

      {commentsQuery.isLoading ? (
        <div className="rounded-2xl border border-white/10 bg-[#131b26] p-8 text-center text-sm text-muted-foreground">
          Đang tải bình luận...
        </div>
      ) : commentsQuery.isError ? (
        <div className="space-y-3 rounded-2xl border border-destructive/20 bg-[#131b26] p-8 text-center">
          <p className="text-sm text-destructive" role="alert">Không tải được danh sách bình luận.</p>
          <Button size="sm" variant="outline" onClick={() => void commentsQuery.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : filteredComments.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#131b26] p-10 text-center text-sm text-muted-foreground">
          {comments.length === 0 ? 'Chưa có bình luận nào cần quản lý.' : 'Không tìm thấy bình luận phù hợp.'}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {filteredComments.length} bình luận
          </p>
          {pagedComments.map((comment) => (
            <article
              key={comment.id}
              className="rounded-2xl border border-white/10 bg-[#131b26] p-4 sm:p-5"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-bold text-white">{comment.user.username}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-primary">{comment.content.title}</span>
                    {comment.parentCommentId && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">
                        <CornerDownRight className="h-3 w-3" />
                        Phản hồi
                      </span>
                    )}
                    {comment.pendingReportCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                        <Flag className="h-3 w-3" />
                        Có báo cáo vi phạm đang chờ xử lý ({comment.pendingReportCount})
                      </span>
                    )}
                    <time className="text-slate-500" dateTime={comment.createdAt}>
                      {new Date(comment.createdAt).toLocaleString('vi-VN')}
                    </time>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
                    {comment.body}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => void handleDelete(comment.id, comment.user.username)}
                  disabled={hideCommentMutation.isPending}
                  aria-label={`Xóa bình luận của ${comment.user.username}`}
                  className="shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                  Xóa
                </Button>
              </div>
            </article>
          ))}

          <div className="flex items-center justify-between border-t border-white/10 pt-4 text-xs text-muted-foreground">
            <span>
              Trang {currentPage} / {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={currentPage === 1}
              >
                Trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={currentPage === totalPages}
              >
                Tiếp
              </Button>
            </div>
          </div>
        </div>
      )}

      {hideCommentMutation.isError && (
        <p className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-center text-xs text-destructive" role="alert">
          Không xóa được bình luận. Vui lòng thử lại.
        </p>
      )}
    </div>
  )
}

export default AdminComments
