import { BrushIcon, EraserIcon, LoaderCircleIcon, type LucideIcon, SparklesIcon, Trash2Icon, Undo2Icon, UserRoundIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { Pixels } from '@/lib/roomCamera'
import { cn } from '@/lib/utils'
import { Bar } from './Bar'
import type { ToolProps } from './tool'

export function Panel({ title, hint, children, action }: { title: string; hint?: string; children: ReactNode; /** Stays in view below the settings. */ action?: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="scroll-quiet min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto p-4">
        <div><h2 className="text-xl font-semibold tracking-tight">{title}</h2>{hint && <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">{hint}</p>}</div>
        {children}
      </div>
      {action && <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-b-2xl border-t border-border bg-(--stage) p-3 @3xl:static @3xl:bg-transparent">{action}</div>}
    </div>
  )
}

export function Apply({ label, disabled, reason, ai, all, onClick }: { label: string; disabled?: boolean; /** Why it cannot be pressed. */ reason?: string; ai?: boolean; /** The same edit for every photo. */ all?: { count: number; onClick: () => void }; onClick: () => void }) {
  return (
    <div className="w-full space-y-1.5">
      <Button size="lg" data-apply className="min-h-12 w-full rounded-xl text-[0.9375rem] font-semibold disabled:bg-white/10 disabled:text-white/60 disabled:opacity-100" disabled={disabled || Boolean(reason)} onClick={onClick}>{ai && <SparklesIcon />}{label}</Button>
      {reason && <p className="text-center text-xs text-muted-foreground">{reason}</p>}
      {all && all.count > 1 && !reason && !disabled && <Button size="sm" variant="ghost" className="min-h-9 w-full" onClick={all.onClick}>{t('用于全部 {n} 张照片', { n: all.count })}</Button>}
    </div>
  )
}

export const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-sm font-medium">{children}</h3>

export function Chips<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; label: string }[]; value: readonly T[]; onPick: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(({ id, label: name }) => (
        <button key={id} type="button" aria-pressed={value.includes(id)} onClick={() => onPick(id)}
          className={cn('min-h-9 rounded-full px-3.5 text-sm font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', value.includes(id) ? 'bg-primary/18 text-primary ring-1 ring-primary/70' : 'bg-background hover:bg-white/14')}>{t(name)}</button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; label: string; icon?: LucideIcon }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-background p-1">
      {options.map(({ id, label: name, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}
          className={cn('flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-xs leading-tight font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', value === id ? 'bg-white/16 text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {Icon && <Icon className="size-4" />}<span className="text-center">{t(name)}</span>
        </button>
      ))}
    </div>
  )
}

export const Percent = ({ label, value, min = 0, max = 100, step = 1, unit = '%', reset, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; unit?: string; reset?: number; onChange: (value: number) => void }) =>
  <Bar label={label} value={value} min={min} max={max} step={step} text={`${min < 0 && value > 0 ? '+' : ''}${value}${unit}`} reset={reset} onChange={onChange} />

export const Color = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <label className="flex h-10 cursor-pointer items-center justify-between gap-3 rounded-lg bg-background pr-1.5 pl-3 text-sm">{label}<input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-7 w-14 cursor-pointer appearance-none overflow-hidden rounded-md border-0 bg-transparent p-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" /></label>
)

export const Wait = ({ children }: { children: ReactNode }) => <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />{children}</p>

/** A small picture made in the browser, as a choice. */
export function DrawnTile({ picture, name, picked, onPick }: { picture?: HTMLCanvasElement | Pixels | null; name: string; picked: boolean; onPick: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current || !picture) return
    canvas.current.width = picture.width
    canvas.current.height = picture.height
    const pen = canvas.current.getContext('2d')!
    if (picture instanceof HTMLCanvasElement) pen.drawImage(picture, 0, 0)
    else pen.putImageData(new ImageData(new Uint8ClampedArray(picture.data), picture.width, picture.height), 0, 0)
  }, [picture])
  return (
    <button type="button" aria-pressed={picked} onClick={onPick} className="group min-w-0 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
      <span className={cn('block aspect-square overflow-hidden rounded-xl bg-background ring-inset transition', picked ? 'ring-3 ring-primary' : 'group-hover:brightness-115')}>{picture && <canvas ref={canvas} className={cn('h-full w-full object-cover', picked && 'rounded-xl p-1')} />}</span>
      <span className="mt-1 line-clamp-2 text-center text-xs leading-tight font-medium">{name}</span>
    </button>
  )
}

/** Size, eraser and quick selections of the brush. */
export function BrushBar({ pad, brush, setBrush, cut }: Pick<ToolProps, 'pad' | 'brush' | 'setBrush' | 'cut'>) {
  useSyncExternalStore(pad.subscribe, pad.snapshot)
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <Button size="sm" variant="ghost" className={cn('min-h-10 flex-1', !brush.erase ? 'bg-white/16' : 'bg-background text-muted-foreground')} aria-pressed={!brush.erase} onClick={() => setBrush({ ...brush, erase: false })}><BrushIcon />{t('画笔')}</Button>
        <Button size="sm" variant="ghost" className={cn('min-h-10 flex-1', brush.erase ? 'bg-white/16' : 'bg-background text-muted-foreground')} aria-pressed={brush.erase} onClick={() => setBrush({ ...brush, erase: true })}><EraserIcon />{t('擦除')}</Button>
        <Button size="sm" variant="ghost" className="size-10" disabled={!pad.canUndo} aria-label={t('撤销笔画')} title={t('撤销笔画')} onClick={() => pad.undo()}><Undo2Icon /></Button>
        <Button size="sm" variant="ghost" className="size-10" disabled={pad.empty} aria-label={t('清除涂抹')} title={t('清除涂抹')} onClick={() => pad.clear()}><Trash2Icon /></Button>
      </div>
      <Bar label={t('画笔大小')} value={Math.round(brush.size * 1000)} min={8} max={250} step={2} text={`${Math.round(brush.size * 1000) / 10}%`} reset={50} typed={(v) => v * 10} onChange={(size) => setBrush({ ...brush, size: size / 1000 })} />
      {cut && <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant="ghost" className="min-h-10 bg-background" onClick={() => pad.fill(cut.mask, false)}><UserRoundIcon />{t('选中人物')}</Button>
        <Button size="sm" variant="ghost" className="min-h-10 bg-background" onClick={() => pad.fill(cut.mask, true)}>{t('选中背景')}</Button>
      </div>}
    </div>
  )
}
