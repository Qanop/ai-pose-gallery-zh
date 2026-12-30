import { ChevronsLeftRightIcon, EyeIcon, MinusIcon, PlusIcon, ScanIcon, SquareSplitHorizontalIcon } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { isTyping } from './keys'
import type { MaskPad } from './maskPad'

/** What one finger or the mouse does. Two fingers and the wheel always zoom, except on an object. */
export type CanvasMode = 'move' | 'brush' | 'object'
export interface Brush { size: number; erase: boolean }

interface Props {
  url: string
  before: string
  width: number
  height: number
  /** Replaces the photo while a tool is being set. */
  preview: HTMLCanvasElement | null
  mode: CanvasMode
  brush: Brush
  pad: MaskPad
  showMask: boolean
  /** As shares of the picture. */
  onMove?: (dx: number, dy: number) => void
  onScale?: (factor: number) => void
  children?: ReactNode
  className?: string
}

interface Point { x: number; y: number }
const MOST = 12

function Copy({ source, className }: { source: HTMLCanvasElement; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current) return
    canvas.current.width = source.width
    canvas.current.height = source.height
    canvas.current.getContext('2d')!.drawImage(source, 0, 0)
  }, [source])
  return <canvas ref={canvas} className={className} />
}

/** The painted area. Drawn at once while the brush moves, not only when React renders. */
function MaskView({ pad, faint, onReady }: { pad: MaskPad; /** The result is visible below, so the paint steps back. */ faint: boolean; onReady: (draw: () => void) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const version = useSyncExternalStore(pad.subscribe, pad.snapshot)
  useEffect(() => {
    const draw = () => {
      const pen = canvas.current?.getContext('2d')
      if (!canvas.current || !pen) return
      if (canvas.current.width !== pad.canvas.width || canvas.current.height !== pad.canvas.height) { canvas.current.width = pad.canvas.width; canvas.current.height = pad.canvas.height }
      pen.clearRect(0, 0, pad.canvas.width, pad.canvas.height)
      pen.drawImage(pad.canvas, 0, 0)
    }
    draw()
    onReady(draw)
  }, [pad, version, onReady])
  return <canvas ref={canvas} className={cn('absolute inset-0 h-full w-full transition-opacity', faint ? 'opacity-0' : 'opacity-50')} />
}

/** The photo with zoom, brush and movable objects. */
export function EditorCanvas({ url, before, width, height, preview, mode, brush, pad, showMask, onMove, onScale, children, className }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const [cursor, setCursor] = useState<Point | null>(null)
  const [comparing, setComparing] = useState(false)
  /** Where the line between the photo before and now stands, in percent. */
  const [split, setSplit] = useState<number | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [panning, setPanning] = useState(false)
  /** The end of the last stroke, for straight lines with the shift key. */
  const stroke = useRef<Point | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const last = useRef<{ x: number; y: number; distance: number } | null>(null)
  const painting = useRef<Point | null>(null)
  const drawMask = useRef<() => void>(() => {})
  const fit = Math.min((size.width - 16) / width, (size.height - 16) / height)

  const clamp = (next: typeof view) => {
    const free = (length: number, box: number) => Math.max(0, (length * fit * next.zoom - box) / 2 + 40)
    const [x, y] = [free(width, size.width), free(height, size.height)]
    return next.zoom <= 1 ? { zoom: 1, x: 0, y: 0 } : { zoom: next.zoom, x: Math.max(-x, Math.min(x, next.x)), y: Math.max(-y, Math.min(y, next.y)) }
  }
  const zoomBy = (factor: number, at: Point = { x: 0, y: 0 }) => setView((now) => {
    const zoom = Math.min(MOST, Math.max(1, now.zoom * factor)), ratio = zoom / now.zoom
    return clamp({ zoom, x: at.x - (at.x - now.x) * ratio, y: at.y - (at.y - now.y) * ratio })
  })
  /** From the middle of the frame. */
  const place = (event: { clientX: number; clientY: number }): Point => { const box = frame.current!.getBoundingClientRect(); return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 } }
  const onPhoto = ({ x, y }: Point): Point => ({ x: (x - view.x) / (width * fit * view.zoom) + 0.5, y: (y - view.y) / (height * fit * view.zoom) + 0.5 })

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => { setSize({ width: entry.contentRect.width, height: entry.contentRect.height }) })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const wheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault()
    const factor = Math.exp(-event.deltaY * 0.002)
    if (mode === 'object' && !event.ctrlKey && !event.metaKey) onScale?.(factor)
    else zoomBy(factor, place(event))
  })
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const listen = (event: WheelEvent) => wheel(event)
    element.addEventListener('wheel', listen, { passive: false })
    return () => element.removeEventListener('wheel', listen)
  }, [])

  const keyDown = useEffectEvent((event: KeyboardEvent) => {
    if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key === '\\') setComparing(true)
    else if (event.key === '0') setView({ zoom: 1, x: 0, y: 0 })
    else if (event.key === 'c') setSplit(split === null ? 50 : null)
    else if (event.key === ' ' && !(event.target as Element).closest('button, summary, a, [role=slider]')) { event.preventDefault(); setPanning(true) }
  })
  useEffect(() => {
    const down = (event: KeyboardEvent) => keyDown(event)
    const up = (event: KeyboardEvent) => { if (event.key === '\\') setComparing(false); if (event.key === ' ') setPanning(false) }
    const leave = () => { setComparing(false); setPanning(false) }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', leave)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', leave) }
  }, [])

  const gesture = () => {
    const [a, b] = [...pointers.current.values()]
    return !a ? null : !b ? { ...a, distance: 0 } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  const release = (id: number) => {
    pointers.current.delete(id)
    last.current = gesture()
    if (painting.current) { painting.current = null; pad.end(); setDrawing(false) }
  }
  const dot = brush.size * Math.max(width, height) * fit * view.zoom
  const shown = comparing ? before : url
  return (
    <div className={cn('min-h-0 min-w-0 overflow-hidden rounded-2xl', className)}>
      <div ref={frame} tabIndex={0} role="region" aria-label={t('照片；滚轮或双指缩放')}
        className="absolute inset-0 overflow-hidden rounded-2xl outline-none select-none bottom-13 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        style={{ touchAction: 'none', cursor: panning ? 'grab' : mode === 'brush' ? 'none' : mode === 'object' ? 'move' : view.zoom > 1 ? 'grab' : 'default' }}
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') zoomBy(1.25)
          else if (event.key === '-') zoomBy(0.8)
          else if (mode === 'object' && event.key.startsWith('Arrow')) { event.preventDefault(); onMove?.(event.key === 'ArrowLeft' ? -0.005 : event.key === 'ArrowRight' ? 0.005 : 0, event.key === 'ArrowUp' ? -0.005 : event.key === 'ArrowDown' ? 0.005 : 0) }
        }}
        onPointerDown={(event) => {
          if (event.button > 1) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const at = place(event)
          pointers.current.set(event.pointerId, at)
          last.current = gesture()
          if (mode === 'brush' && !panning && event.button === 0 && !event.altKey && pointers.current.size === 1) { const to = onPhoto(at); painting.current = to; setDrawing(true); pad.begin(); pad.line(event.shiftKey && !pad.empty && stroke.current ? stroke.current : to, to, brush.size, brush.erase); stroke.current = to; drawMask.current() }
          // The second finger means zoom, so the first dot was not meant.
          else if (painting.current) { painting.current = null; pad.undo(); setDrawing(false) }
        }}
        onPointerMove={(event) => {
          const at = place(event)
          if (mode === 'brush') setCursor(event.pointerType === 'touch' && !painting.current ? null : at)
          if (!pointers.current.has(event.pointerId)) return
          pointers.current.set(event.pointerId, at)
          if (painting.current) { const to = onPhoto(at); pad.line(painting.current, to, brush.size, brush.erase); painting.current = to; stroke.current = to; drawMask.current(); return }
          const now = gesture(), old = last.current
          last.current = now
          if (!now || !old) return
          const pinch = now.distance && old.distance ? now.distance / old.distance : 1
          if (mode === 'object' && !panning && event.buttons !== 4) { onMove?.((now.x - old.x) / (width * fit * view.zoom), (now.y - old.y) / (height * fit * view.zoom)); if (pinch !== 1) onScale?.(pinch); return }
          if (pinch !== 1) zoomBy(pinch, now)
          setView((view) => clamp({ ...view, x: view.x + now.x - old.x, y: view.y + now.y - old.y }))
        }}
        onPointerUp={(event) => release(event.pointerId)}
        onPointerCancel={(event) => release(event.pointerId)}
        onPointerLeave={() => setCursor(null)}
        onDoubleClick={(event) => { if (mode === 'move' || panning) { if (view.zoom > 1) setView({ zoom: 1, x: 0, y: 0 }); else zoomBy(2.5, place(event)) } }}>
        <div className="pointer-events-none absolute top-1/2 left-1/2 shadow-2xl" style={{ width: width * fit * view.zoom, height: height * fit * view.zoom, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)` }}>
          {shown && <img src={shown} alt={comparing ? t('原照片') : t('当前照片')} draggable={false} className="h-full w-full object-contain" />}
          {preview && !comparing && <Copy source={preview} className="absolute inset-0 h-full w-full" />}
          {split !== null && !comparing && before && (
            <>
              <span className="absolute inset-0 bg-(--stage)" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}><img src={before} alt="" draggable={false} className="h-full w-full object-contain" /></span>
              <span role="slider" tabIndex={0} aria-label={t('前后对比')} aria-valuenow={Math.round(split)} aria-valuemin={0} aria-valuemax={100}
                className="group/split pointer-events-auto absolute inset-y-0 -ml-5 flex w-10 cursor-ew-resize touch-none justify-center outline-none" style={{ left: `${split}%` }}
                onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId) }}
                onPointerMove={(event) => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; event.stopPropagation(); const box = event.currentTarget.parentElement!.getBoundingClientRect(); setSplit(Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100))) }}
                onKeyDown={(event) => { const by = event.key === 'ArrowLeft' ? -2 : event.key === 'ArrowRight' ? 2 : 0; if (by) { event.preventDefault(); event.stopPropagation(); setSplit(Math.min(100, Math.max(0, split + by))) } }}>
                <span className="h-full w-0.5 bg-white shadow-[0_0_6px_rgb(0_0_0/0.6)]" />
                <span className="absolute top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg group-focus-visible/split:ring-3 group-focus-visible/split:ring-ring"><ChevronsLeftRightIcon className="size-4" /></span>
              </span>
            </>
          )}
          {showMask && !comparing && <MaskView pad={pad} faint={Boolean(preview) && !drawing} onReady={(draw) => { drawMask.current = draw }} />}
        </div>
        {mode === 'brush' && !panning && cursor && <span className="pointer-events-none absolute top-1/2 left-1/2 rounded-full border-2 border-white mix-blend-difference" style={{ width: dot, height: dot, transform: `translate(-50%, -50%) translate(${cursor.x}px, ${cursor.y}px)` }} />}
      </div>
      <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center rounded-full bg-(--panel) p-1 text-white [&_button]:size-9 [&_button]:rounded-full [&_button:hover]:bg-white/15">
        <Button variant="ghost" size="icon" aria-pressed={comparing} aria-label={t('原照片')} className="select-none aria-pressed:text-primary" title={`${t('按住显示原照片')} (\\)`}
          onPointerDown={() => setComparing(true)} onPointerUp={() => setComparing(false)} onPointerLeave={() => setComparing(false)} onPointerCancel={() => setComparing(false)}
          onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') setComparing(true) }} onKeyUp={() => setComparing(false)} onBlur={() => setComparing(false)} onContextMenu={(event) => event.preventDefault()}><EyeIcon /></Button>
        <Button variant="ghost" size="icon" aria-pressed={split !== null} aria-label={t('前后对比')} className="aria-pressed:text-primary" title={`${t('前后对比')} (C)`} onClick={() => setSplit(split === null ? 50 : null)}><SquareSplitHorizontalIcon /></Button>
        <span className="mx-1 h-5 w-px bg-white/20" />
        <Button variant="ghost" size="icon" aria-label={t('缩小图片')} disabled={view.zoom <= 1} onClick={() => zoomBy(0.8)}><MinusIcon /></Button>
        <span className="w-11 text-center text-xs tabular-nums">{Math.round(view.zoom * 100)}%</span>
        <Button variant="ghost" size="icon" aria-label={t('放大图片')} disabled={view.zoom >= MOST} onClick={() => zoomBy(1.25)}><PlusIcon /></Button>
        <Button variant="ghost" size="icon" aria-label={t('适应窗口')} title={`${t('适应窗口')} (0)`} onClick={() => setView({ zoom: 1, x: 0, y: 0 })}><ScanIcon /></Button>
      </div>
      {children}
    </div>
  )
}
