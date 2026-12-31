import { LoaderCircleIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef } from 'react'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import type { ExtractItem } from './extraction'

interface Props { items: ExtractItem[]; current?: ExtractItem; label: string; onPick: (id: string) => void; /** After the last one: add another. */ children: ReactNode }

/** The source photos by name, like the groups of the photoshoot. */
export function PhotoChips({ items, current, label, onPick, children }: Props) {
  const row = useRef<HTMLDivElement>(null)
  const id = current?.photo.id
  // Only the row moves: scrollIntoView would also move the page of a phone.
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (row.current && chip) row.current.scrollLeft = chip.offsetLeft - row.current.offsetLeft - (row.current.clientWidth - chip.offsetWidth) / 2
  }, [id])
  return (
    <div ref={row} role="group" aria-label={label} className="scroll-quiet flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto p-1">
      {items.map((item) => {
        const { photo, title, pending, describing } = item, on = item === current, n = photo.proposals.length, busy = pending.length > 0 || describing
        return (
          <button key={photo.id} type="button" aria-pressed={on} title={title} onClick={() => onPick(photo.id)} className={cn('flex h-12 max-w-56 shrink-0 items-center gap-2.5 rounded-xl pr-3.5 pl-1.5 text-left transition outline-none focus-visible:ring-3 focus-visible:ring-ring', on ? 'bg-white/16' : 'bg-background text-muted-foreground hover:text-foreground')}>
            <span className="relative size-9 shrink-0 overflow-hidden rounded-lg bg-black/40">
              <img src={photo.url} alt="" className="h-full w-full object-cover object-top" />
              {busy && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white"><LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" /></span>}
            </span>
            <span className="min-w-0"><span className="block truncate text-sm font-medium">{title}</span><span className="block text-xs text-muted-foreground tabular-nums">{describing ? t('正在描述…') : t('{n} 张候选', { n })}</span></span>
          </button>
        )
      })}
      <span className="shrink-0 [&_button]:size-12">{children}</span>
    </div>
  )
}
