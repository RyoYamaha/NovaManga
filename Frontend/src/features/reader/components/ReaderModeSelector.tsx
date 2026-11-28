import { BookOpen, MousePointerClick, ScrollText } from 'lucide-react'
import type { ReaderMode } from '../types/reader.types'

interface ReaderModeSelectorProps {
  mode: ReaderMode
  onChange: (mode: ReaderMode) => void
}

const MODES: { id: ReaderMode; icon: typeof BookOpen; label: string; shortLabel: string }[] = [
  { id: 'flip', icon: BookOpen, label: 'Sách lật', shortLabel: 'Lật' },
  { id: 'page', icon: MousePointerClick, label: 'Bấm chuyển trang', shortLabel: 'Bấm' },
  { id: 'scroll', icon: ScrollText, label: 'Cuộn dọc', shortLabel: 'Cuộn' },
]

export function ReaderModeSelector({ mode, onChange }: ReaderModeSelectorProps) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="font-semibold opacity-60 text-[11px] uppercase tracking-wider">
        Chế độ đọc
      </legend>
      <div
        role="group"
        aria-label="Chế độ đọc"
        className="flex items-center gap-1 rounded-xl border border-border/80 p-1"
      >
        {MODES.map(({ id, icon: Icon, label, shortLabel }) => {
          const active = mode === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-pressed={active}
              aria-label={label}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'opacity-70 hover:bg-white/10'
              }`}
              title={label}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="sm:hidden">{shortLabel}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
