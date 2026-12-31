import { type LucideIcon, Maximize2Icon, Minimize2Icon } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import { isTyping } from '@/components/editor/keys'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { DropStage } from './DropStage'
import { InPanel } from './inPanel'
import { useShownTool } from './useShownTool'

export interface StageTool<T extends string> { id: T; icon: LucideIcon; label: string; /** What it does or what is chosen in it. */ note: string; /** Instead of the icon. */ image?: string; /** A setting rather than a step of the work. */ minor?: boolean }

interface Props<T extends string> {
  label: string
  /** Behind everything: the light of the stage. */
  glow?: ReactNode
  /** Next to the full screen button. */
  top: ReactNode
  tools: StageTool<T>[]
  tool: T
  onTool: (tool: T) => void
  panel: ReactNode
  /** Changes when the panel shows something else, which then starts at the top. */
  panelKey: string
  /** Above the action, for instance the running queue. */
  status?: ReactNode
  /** What the page is for. Stays within reach on small screens. */
  action?: ReactNode
  /** Other keys than those for the tools and full screen. */
  onKey?: (key: string) => boolean
  onFiles: (files: File[]) => void
  children: ReactNode
}

/** A page as a stage: tools on the left, large pictures in the middle, settings on the right. */
export function ToolStage<T extends string>({ label, glow, top, tools, tool, onTool, panel, panelKey, status, action, onKey, onFiles, children }: Props<T>) {
  const [large, setLarge] = useState(false)
  const rail = useShownTool(tool)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [panelKey])
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTyping(event.target) || event.altKey || document.querySelector('[role=dialog]')) return
    if (event.metaKey || event.ctrlKey) {
      if (event.key === 'Enter') { event.preventDefault(); document.querySelector<HTMLButtonElement>('.photo-stage [data-apply]')?.click() }
      return
    }
    const next = tools[Number(event.key) - 1]
    if (next) onTool(next.id)
    else if (onKey?.(event.key)) event.preventDefault()
    else if (event.key.toLowerCase() === 'f') setLarge(!large)
    else if (event.key === 'Escape') setLarge(false)
  })
  useEffect(() => { const listen = (event: KeyboardEvent) => key(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen) }, [])
  useEffect(() => { if (!large) return; const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = old } }, [large])
  const full = large ? t('退出全屏') : t('全屏')
  return (
    <DropStage label={label} onFiles={onFiles} className={large ? 'fixed inset-0 z-40 overflow-y-auto' : 'rounded-2xl'}>
      {glow && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[70dvh] overflow-hidden [mask-image:linear-gradient(black_55%,transparent)] @3xl:h-full @3xl:[mask-image:none]">{glow}</div>}
      <div className={cn('flex min-w-0 flex-col gap-2.5 p-2.5', large ? 'min-h-full @3xl:h-full' : '@3xl:h-[max(35rem,calc(100dvh-5rem))]')}>
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">{top}</div>
          <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-pressed={large} aria-label={full} title={`${full} (F)`} onClick={() => setLarge(!large)}>{large ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
        </div>
        <div className="grid min-w-0 gap-2.5 @3xl:min-h-0 @3xl:flex-1 @3xl:grid-cols-[5.5rem_minmax(0,1fr)_20rem] @6xl:grid-cols-[5.5rem_minmax(0,1fr)_23rem]">
          <nav ref={rail} aria-label={t('工具')} className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto rounded-2xl bg-(--panel) p-1.5 @3xl:max-h-full @3xl:flex-col @3xl:self-start @3xl:overflow-y-auto">
            {tools.map(({ id, icon: Icon, label: name, note, image, minor }, i) => (
              <button key={id} type="button" aria-pressed={tool === id} aria-label={`${name}: ${note}`} title={`${note} (${i + 1})`} onClick={() => onTool(id)}
                className={cn('flex w-19 shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[0.6875rem] font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset @3xl:w-auto', tool === id ? 'bg-primary/18 text-primary' : 'text-muted-foreground hover:bg-background hover:text-foreground')}>
                {image
                  ? <span className={cn('size-13 overflow-hidden rounded-lg', tool === id && 'ring-2 ring-primary')}><img src={image} alt="" className="h-full w-full object-cover object-top" /></span>
                  : <span className={cn('flex items-center justify-center rounded-lg', minor ? 'h-8 w-13' : 'size-13 bg-background')}><Icon className="size-5" strokeWidth={1.75} /></span>}
                <span className="max-w-full text-center leading-tight">{name}</span>
              </button>
            ))}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-col">{children}</div>
          <div className="flex min-h-0 min-w-0 flex-col rounded-2xl bg-(--panel)">
            <div ref={scroll} className="scroll-quiet min-h-0 min-w-0 flex-1 p-4 @3xl:overflow-y-auto"><InPanel value>{panel}</InPanel></div>
            {status && <div className="grid shrink-0 gap-2.5 border-t border-border p-3">{status}</div>}
            {action && <div className="hidden shrink-0 gap-2 border-t border-border p-3 @3xl:grid">{action}</div>}
          </div>
        </div>
      </div>
      {action && (
        <div className="sticky bottom-0 z-30 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @3xl:hidden [@media(max-height:30rem)]:static">
          <div className="grid gap-2 rounded-2xl border border-border bg-(--stage) p-2 shadow-lg">{action}</div>
        </div>
      )}
    </DropStage>
  )
}

/** The one button that does the work of the page. */
export const MAIN_BUTTON = 'h-auto min-h-12 w-full rounded-xl text-[0.9375rem] font-semibold whitespace-normal disabled:bg-white/10 disabled:text-white/60 disabled:opacity-100'
/** What stands next to it. */
export const SIDE_BUTTON = 'h-auto min-h-10 w-full bg-background whitespace-normal'

/** A stage without content yet says what to do first. */
export const StageStart = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
    <p className="text-3xl font-semibold tracking-tight text-balance @5xl:text-4xl">{title}</p>
    <p className="mt-3 max-w-[52ch] text-pretty text-muted-foreground">{text}</p>
    <div className="mt-7 flex flex-wrap items-center justify-center gap-2">{children}</div>
  </div>
)
