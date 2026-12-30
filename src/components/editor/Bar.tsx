import { useEffect, useRef, useState } from 'react'
import { t } from '@/i18n'

interface Props {
  label: string
  value: number
  min: number
  max: number
  step?: number
  text: string
  /** Double click goes back to this. Without it, sliders with two sides go back to 0. */
  reset?: number
  /** What a typed number means, when the slider counts in another way. */
  typed?: (value: number) => number
  onChange: (value: number) => void
}

/** A whole row to drag. Fingers move it relatively, so scrolling past it changes nothing. */
export function Bar({ label, value, min, max, step = 1, text, reset, typed = (v) => v, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const grab = useRef<{ x: number; value: number; jump: boolean; moved: boolean } | null>(null)
  const [writing, setWriting] = useState<string>()
  const share = (v: number) => (Math.min(max, Math.max(min, v)) - min) / (max - min)
  const zero = min < 0 && max > 0 ? share(0) : 0, at = share(value), home = reset ?? (min < 0 && max > 0 ? 0 : undefined)
  const give = (next: number) => {
    const digits = (String(step).split('.')[1] ?? '').length, snapped = Number(Math.min(max, Math.max(min, min + Math.round((next - min) / step) * step)).toFixed(digits))
    if (snapped !== value) onChange(snapped)
  }
  const finish = () => {
    const number = Number(writing?.replace(',', '.').replace(/[^\d.+-]/g, ''))
    if (writing?.trim() && Number.isFinite(number)) give(typed(number))
    setWriting(undefined)
  }
  return (
    <div className="editor-bar group/bar relative flex h-10 touch-pan-y cursor-ew-resize items-center overflow-hidden rounded-lg bg-background text-sm select-none has-[input[type=range]:focus-visible]:ring-2 has-[input[type=range]:focus-visible]:ring-ring"
      title={home === undefined ? undefined : t('双击恢复')}
      onPointerDown={(event) => {
        if (event.button || writing !== undefined) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const box = event.currentTarget.getBoundingClientRect(), jump = event.pointerType === 'mouse'
        const start = jump ? min + ((event.clientX - box.left) / box.width) * (max - min) : value
        grab.current = { x: event.clientX, value: start, jump, moved: false }
        input.current?.focus({ preventScroll: true })
      }}
      onPointerMove={(event) => {
        const from = grab.current
        if (!from) return
        const by = event.clientX - from.x
        if (!from.moved && Math.abs(by) < 3) return
        from.moved = true
        give(from.value + (by / event.currentTarget.getBoundingClientRect().width) * (max - min) * (event.shiftKey ? 0.2 : 1))
      }}
      onPointerUp={() => { if (grab.current?.jump && !grab.current.moved) give(grab.current.value); grab.current = null }}
      onPointerCancel={() => { grab.current = null }}
      onDoubleClick={() => { if (home !== undefined) give(home) }}>
      <span aria-hidden className="absolute inset-y-0 bg-white/16" style={{ left: `${Math.min(zero, at) * 100}%`, width: `${Math.abs(at - zero) * 100}%` }} />
      <span aria-hidden className="absolute bottom-0 h-2.5 w-1 rounded-t-full bg-primary transition-[height] group-hover/bar:h-4" style={{ left: `clamp(1px, calc(${at * 100}% - 1.5px), calc(100% - 5px))` }} />
      <input ref={input} type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={text} onChange={(event) => onChange(Number(event.target.value))} className="pointer-events-none absolute inset-0 opacity-0" />
      <span className="pointer-events-none relative min-w-0 flex-1 truncate pl-3">{label}</span>
      {writing === undefined
        ? <button type="button" tabIndex={-1} title={t('输入数值')} className="relative h-full cursor-text pr-3 pl-4 tabular-nums text-muted-foreground hover:text-foreground" onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} onClick={() => setWriting(text.replace(/[^\d.,+-]/g, ''))}>{text}</button>
        : <Typed value={writing} label={label} onChange={setWriting} onDone={finish} onCancel={() => setWriting(undefined)} />}
    </div>
  )
}

function Typed({ value, label, onChange, onDone, onCancel }: { value: string; label: string; onChange: (value: string) => void; onDone: () => void; onCancel: () => void }) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { field.current?.select() }, [])
  return <input ref={field} type="text" inputMode="decimal" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onDone} onPointerDown={(event) => event.stopPropagation()}
    onKeyDown={(event) => { if (event.key === 'Enter') onDone(); else if (event.key === 'Escape') { event.stopPropagation(); onCancel() } }}
    className="relative mr-1.5 h-7 w-16 rounded-md bg-black/50 px-2 text-right tabular-nums ring-2 ring-ring outline-none" />
}
