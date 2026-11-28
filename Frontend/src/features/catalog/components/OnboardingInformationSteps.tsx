import {
  Bookmark,
  CheckCircle2,
  Coins,
  MessageSquare,
  Sliders,
  Smartphone,
} from 'lucide-react'

export function OnboardingCoinStep() {
  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div className="space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <Coins className="h-3.5 w-3.5" /> Hệ thống Coin
        </span>
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
          Đọc thử trước. <span className="text-amber-300">Mở khóa khi muốn.</span>
        </h1>
        <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
          NovaManga cho phép đọc truyện miễn phí và các chương đầu của truyện trả phí.
          Bạn chỉ sử dụng Coin khi quyết định mua truyện hoặc một gói chương.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex min-h-56 flex-col justify-between rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase text-emerald-400">Miễn phí</span>
              <span className="text-xs text-muted-foreground">Không cần Coin</span>
            </div>
            <h3 className="text-lg font-bold text-white">Nội dung miễn phí</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Truyện miễn phí và bản dịch cộng đồng có thể được đọc mà không cần mua Coin.
            </p>
          </div>
          <div className="flex items-center gap-2 border-t border-white/5 pt-4 text-xs font-semibold text-emerald-400">
            <CheckCircle2 className="h-4 w-4" /> Không cần thanh toán
          </div>
        </div>

        <div className="flex min-h-56 flex-col justify-between rounded-2xl border border-amber-400/30 bg-gradient-to-b from-amber-400/[0.08] to-[#131b26] p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amber-400/10 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-300">Trả phí</span>
              <span className="text-xs text-amber-200">Toàn truyện</span>
            </div>
            <h3 className="text-lg font-bold text-white">Mua toàn bộ truyện</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Mua một lần để mở khóa truyện theo chế độ toàn bộ truyện. Giá được hiển thị trước khi xác nhận.
            </p>
          </div>
          <div className="flex items-center gap-2 border-t border-white/5 pt-4 text-xs font-semibold text-amber-300">
            <CheckCircle2 className="h-4 w-4" /> Xác nhận trước khi trừ Coin
          </div>
        </div>

        <div className="flex min-h-56 flex-col justify-between rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase text-primary">Linh hoạt</span>
              <span className="text-xs text-muted-foreground">10 chương / gói</span>
            </div>
            <h3 className="text-lg font-bold text-white">Mua theo gói chương</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Chỉ mở khóa gói 10 chương đang muốn đọc. Bạn có thể mua thêm các gói tiếp theo.
            </p>
          </div>
          <div className="flex items-center gap-2 border-t border-white/5 pt-4 text-xs font-semibold text-primary">
            <CheckCircle2 className="h-4 w-4" /> Quyền truy cập được lưu
          </div>
        </div>
      </div>
    </div>
  )
}

export function OnboardingReaderStep() {
  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div className="space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
          <Sliders className="h-3.5 w-3.5" /> Trình đọc Manga &amp; Novel
        </span>
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
          Đọc theo cách của bạn
        </h1>
        <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
          NovaManga cung cấp chế độ đọc riêng cho truyện tranh và tiểu thuyết,
          kèm công cụ lưu tiến độ và tương tác cộng đồng.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-400">
            <Smartphone className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-bold text-white">Trình đọc Manga đa chế độ</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Tùy chỉnh chế độ cuộn dọc liên tục (Webtoon) mượt mà cho điện thoại, hoặc chế độ lật từng trang
            (trang đơn / trang đôi) chuẩn phong cách manga Nhật Bản.
          </p>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400">
            <Sliders className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-bold text-white">Tùy biến giao diện đọc Novel</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Tự do điều chỉnh kích cỡ chữ, khoảng cách dòng, chuyển đổi màu nền (Dark, Sepia, Black) và phông chữ
            để chống mỏi mắt khi đọc tiểu thuyết nhiều giờ liền.
          </p>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
            <Bookmark className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-bold text-white">Tủ sách &amp; Đồng bộ tiến độ tự động</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Hệ thống tự động ghi nhớ vị trí chương và trang bạn đang đọc dở. Chuyển đổi giữa điện thoại và máy tính
            mà không sợ bị mất dấu câu chuyện.
          </p>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#131b26] p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
            <MessageSquare className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-bold text-white">Thảo luận &amp; Bình luận cộng đồng</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Chia sẻ cảm nhận, thảo luận các tình tiết bất ngờ và tương tác cùng hàng ngàn độc giả khác
            ngay ở cuối mỗi chương truyện.
          </p>
        </div>
      </div>
    </div>
  )
}
