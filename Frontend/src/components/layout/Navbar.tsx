import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, LogOut, Search, Coins } from 'lucide-react'
import { authService } from '@/features/auth/api/auth.service'
import { notificationService } from '@/features/notifications/api/notification.service'
import { getNotificationDisplayMessage } from '@/features/notifications/types/notification'
import { financeService } from '@/services/finance.service'
import { getRoleHomePath } from '@/lib/role-home'
import { REFRESH_TOKEN_KEY, useAuthStore } from '@/stores/auth-store'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function Navbar() {
  // Điều hướng trang, đọc route hiện tại và xóa cache sau khi đăng xuất.
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const showReaderDiscovery = !user || user.role === 'Reader'
  
  // Xác định tab danh mục đang chọn; cùng danh sách này được render cho desktop/mobile.
  const isNovel = location.pathname.includes('/novel')
  const isManga = location.pathname.includes('/manga')
  const isAllContent = location.pathname === '/'
    const contentCategories = [
    { to: '/', label: 'Chung', active: isAllContent },
    { to: '/manga', label: 'Manga', active: isManga },
    { to: '/novel', label: 'Novel', active: isNovel },
  ]

  // Lấy thao tác đăng xuất từ Zustand; query là nội dung ô tìm kiếm.
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const [query, setQuery] = useState('')

  // Chỉ tải thông báo cho user đã đăng nhập; số chưa đọc được làm mới mỗi phút.
  const unread = useQuery({
    queryKey: ['unread-count'],
    enabled: !!user,
    refetchInterval: 60_000,
    queryFn: async () => (await notificationService.getUnreadCount()).data,
  })

  // Lấy danh sách thông báo để hiển thị tối đa 5 mục trong menu.
  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    enabled: !!user,
    queryFn: async () => (await notificationService.getAll()).data,
  })

  // Số dư ví chỉ được tải và hiển thị cho Reader đã đăng nhập.
  const walletQuery = useQuery({
    queryKey: ['my-wallet'],
    enabled: !!user && user.role === 'Reader',
    queryFn: async () => (await financeService.getWalletBalance()).data,
  })

  // Gửi từ khóa lên URL để trang Home đọc và gọi API tìm kiếm.
  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    navigate(`/?search=${encodeURIComponent(q)}`)
  }

  // Thu hồi refresh token nếu có; dù request lỗi vẫn xóa phiên phía client,
  // làm sạch cache dữ liệu và chuyển người dùng về trang đăng nhập.
  const handleLogout = async () => {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    try {
      if (refreshToken) await authService.logout(refreshToken)
    } catch {
      // Thu hồi thất bại vẫn phải đăng xuất phía client
    } finally {
      clearAuth()
      queryClient.clear()
      navigate('/login', { replace: true })
    }
  }

  // Chuẩn bị tên, chữ cái avatar và số thông báo để hiển thị trên Navbar.
  const displayName = user?.username ?? user?.email ?? 'User'
  const initial = displayName.charAt(0).toUpperCase()
  const unreadCount = unread.data ?? 0

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-[#1a2533]">
      <div className="flex h-12 items-center gap-2 px-3 sm:gap-4 sm:px-5">
        <div className="flex shrink-0 items-center gap-3 sm:gap-6">
          <Link to={getRoleHomePath(user)} className="text-lg font-extrabold tracking-tight sm:text-xl">
            <span className="text-primary">Nova</span>Manga
          </Link>

          {/* Điều hướng danh mục truyện trên màn hình desktop. */}
          {showReaderDiscovery && (
            <div className="hidden md:flex items-center rounded-xl border border-border/70 bg-card p-1">
              {contentCategories.map((category) => (
                <Link
                  key={category.to}
                  to={category.to}
                  aria-current={category.active ? 'page' : undefined}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                    category.active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                  }`}
                >
                  {category.label}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Ô tìm kiếm; submit sẽ đưa từ khóa vào query string của trang Home. */}
        {showReaderDiscovery && (
          <form onSubmit={handleSearch} className="relative mx-auto w-full max-w-xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)} //thay đổi stage
              placeholder="Tìm truyện..."
              className="h-10 rounded-xl border-border/80 bg-card pl-9 placeholder:text-muted-foreground/75 focus-visible:ring-primary"
              aria-label="Tìm kiếm"
            />
          </form>
        )}

        {/* Đã đăng nhập: hiện thông báo, ví Reader và menu tài khoản.
            Chưa đăng nhập: chỉ hiện nút đi đến trang login. */}
        {user ? (
          <nav className="ml-auto flex shrink-0 items-center gap-1">
            {/* 1. Nút Thông báo (Cho tất cả các Role) */}
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground h-9 w-9 relative outline-none"
                aria-label="Thông báo"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="font-semibold text-sm">Thông báo mới</span>
                </div>
                <DropdownMenuSeparator />
                <div className="max-h-[300px] overflow-y-auto">
                  {notificationsQuery.isLoading && (
                    <div className="p-4 text-center text-sm text-muted-foreground">Đang tải...</div>
                  )}
                  {notificationsQuery.data && notificationsQuery.data.length === 0 && (
                    <div className="p-4 text-center text-sm text-muted-foreground">Không có thông báo nào.</div>
                  )}
                  {notificationsQuery.data && notificationsQuery.data.slice(0, 5).map((notification) => (
                    <DropdownMenuItem key={notification.id} onClick={() => navigate('/inbox')} className="flex flex-col items-start gap-1 p-3 cursor-pointer">
                      <span className={`text-sm ${notification.isRead ? 'text-muted-foreground' : 'font-medium'}`}>
                        {getNotificationDisplayMessage(notification.message)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(notification.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="p-0">
                  <Button variant="ghost" className="w-full justify-center rounded-none font-semibold text-sm h-10" onClick={() => navigate('/inbox')}>
                    Xem tất cả
                  </Button>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Các tính năng chung cho Reader */}
            {user.role === 'Reader' && (
              <>
                <Button variant="ghost" size="sm" asChild className="rounded-xl border border-amber-400/20 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 font-bold px-3">
                  <Link to="/wallet">
                    <Coins className="mr-1.5 h-3.5 w-3.5 text-amber-400" />
                    <span>{new Intl.NumberFormat('vi-VN').format(walletQuery.data?.balance ?? 0)}</span>
                  </Link>
                </Button>

              </>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger
                className="ml-1 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Menu tài khoản"
              >
                <Avatar className="h-8 w-8">
                  <AvatarFallback>{initial}</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="px-2 py-1.5 text-sm font-semibold truncate">{displayName}</div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="text-red-600">
                  <LogOut className="mr-2 h-4 w-4" /> Đăng xuất
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
        ) : (
          <Button asChild size="sm" className="ml-auto shrink-0">
            <Link to="/login">Đăng nhập</Link>
          </Button>
        )}
      </div>
      {/* Điều hướng danh mục thay thế cho desktop nav trên màn hình nhỏ. */}
      <nav
        className="flex gap-1 overflow-x-auto border-t border-border/70 px-3 py-2 md:hidden"
        aria-label="Danh mục truyện"
      >
        {contentCategories.map((category) => (
          <Link
            key={category.to}
            to={category.to}
            aria-current={category.active ? 'page' : undefined}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              category.active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            }`}
          >
            {category.label}
          </Link>
        ))}
      </nav>
    </header>
  )
}

export default Navbar