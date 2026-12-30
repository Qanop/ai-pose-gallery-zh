import { BrushIcon, EraserIcon, LoaderCircleIcon, type LucideIcon, SparklesIcon, Trash2Icon, Undo2Icon, UserRoundIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react'
import { Slider } from '@/components/common/Slider'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { Pixels } from '@/lib/roomCamera'
import { cn } from '@/lib/utils'
import type { ToolProps } from './tool'

export function Panel({ title, hint, children, action }: { title: string; hint?: string; children: ReactNode; /** Stays in view below the settings. */ action?: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto p-4">
        <div><h2 className="text-base font-semibold">{title}</h2>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>
        {children}
      </div>
      {action && <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-b-2xl border-t border-border/60 bg-muted p-3 @3xl:static">{action}</div>}
    </div>
  )
}

export function Apply({ label, disabled, reason, ai, onClick }: { label: string; disabled?: boolean; /** Why it cannot be pressed. */ reason?: string; ai?: boolean; onClick: () => void }) {
  return (
    <div className="w-full space-y-1.5">
      <Button size="lg" className="min-h-11 w-full" disabled={disabled || Boolean(reason)} onClick={onClick}>{ai && <SparklesIcon />}{label}</Button>
      {reason && <p className="text-center text-xs text-muted-foreground">{reason}</p>}
    </div>
  )
}

export const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-sm font-medium">{children}</h3>

export function Chips<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; label: string }[]; value: readonly T[]; onPick: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(({ id, label: name }) => (
        <button key={id} type="button" aria-pressed={value.includes(id)} onClick={() => onPick(id)}
          className={cn('min-h-9 rounded-full px-3.5 text-sm font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', value.includes(id) ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-background/60')}>{t(name)}</button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; label: string; icon?: LucideIcon }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-background p-1">
      {options.map(({ id, label: name, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}
          className={cn('flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-xs leading-tight font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', value === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
          {Icon && <Icon className="size-4" />}<span className="text-center">{t(name)}</span>
        </button>
      ))}
    </div>
  )
}

export const Percent = ({ label, value, min = 0, max = 100, step = 1, unit = '%', onChange }: { label: string; value: number; min?: number; max?: number; step?: number; unit?: string; onChange: (value: number) => void }) =>
  <Slider label={label} value={value} min={min} max={max} step={step} text={`${min < 0 && value > 0 ? '+' : ''}${value}${unit}`} onChange={onChange} />

export const Color = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <label className="flex min-h-9 items-center justify-between gap-3 text-sm">{label}<input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-8 w-14 cursor-pointer rounded-md border border-border bg-transparent" /></label>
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
    <button type="button" aria-pressed={picked} onClick={onPick} className="min-w-0 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
      <span className={cn('block aspect-square overflow-hidden rounded-xl bg-background ring-inset', picked && 'ring-4 ring-emerald-500')}>{picture && <canvas ref={canvas} className={cn('h-full w-full object-cover', picked && 'rounded-xl p-1')} />}</span>
      <span className="mt-1 line-clamp-2 text-center text-xs leading-tight font-medium">{name}</span>
    </button>
  )
}

/** Size, eraser and quick selections of the brush. */
export function BrushBar({ pad, brush, setBrush, cut }: Pick<ToolProps, 'pad' | 'brush' | 'setBrush' | 'cut'>) {
  useSyncExternalStore(pad.subscribe, pad.snapshot)
  return (
    <div className="space-y-2 rounded-xl bg-background p-3">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant={brush.erase ? 'outline' : 'default'} aria-pressed={!brush.erase} onClick={() => setBrush({ ...brush, erase: false })}><BrushIcon />{t('画笔')}</Button>
        <Button size="sm" variant={brush.erase ? 'default' : 'outline'} aria-pressed={brush.erase} onClick={() => setBrush({ ...brush, erase: true })}><EraserIcon />{t('擦除')}</Button>
        <Button size="sm" variant="ghost" disabled={!pad.canUndo} aria-label={t('撤销笔画')} title={t('撤销笔画')} onClick={() => pad.undo()}><Undo2Icon /></Button>
        <Button size="sm" variant="ghost" disabled={pad.empty} aria-label={t('清除涂抹')} title={t('清除涂抹')} onClick={() => pad.clear()}><Trash2Icon /></Button>
      </div>
      <Slider label={t('画笔大小')} value={Math.round(brush.size * 1000)} min={8} max={250} step={2} text={`${Math.round(brush.size * 1000) / 10}%`} onChange={(size) => setBrush({ ...brush, size: size / 1000 })} />
      {cut && <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={() => pad.fill(cut.mask, false)}><UserRoundIcon />{t('选中人物')}</Button>
        <Button size="sm" variant="outline" onClick={() => pad.fill(cut.mask, true)}>{t('选中背景')}</Button>
      </div>}
    </div>
  )
}
