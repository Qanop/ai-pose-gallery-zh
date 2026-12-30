import { EyeIcon, MinusIcon, PlusIcon, ScanIcon } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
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
function MaskView({ pad, onReady }: { pad: MaskPad; onReady: (draw: () => void) => void }) {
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
  return <canvas ref={canvas} className="absolute inset-0 h-full w-full opacity-50" />
}

/** The photo with zoom, brush and movable objects. */
export function EditorCanvas({ url, before, width, height, preview, mode, brush, pad, showMask, onMove, onScale, children, className }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const [cursor, setCursor] = useState<Point | null>(null)
  const [comparing, setComparing] = useState(false)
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

  const gesture = () => {
    const [a, b] = [...pointers.current.values()]
    return !a ? null : !b ? { ...a, distance: 0 } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  const release = (id: number) => {
    pointers.current.delete(id)
    last.current = gesture()
    if (painting.current) { painting.current = null; pad.end() }
  }
  const dot = brush.size * Math.max(width, height) * fit * view.zoom
  const shown = comparing ? before : url
  return (
    <div className={cn('min-h-0 min-w-0 overflow-hidden rounded-2xl bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:24px_24px]', className)}>
      <div ref={frame} tabIndex={0} role="region" aria-label={t('照片；滚轮或双指缩放')}
        className="absolute inset-0 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        style={{ touchAction: 'none', cursor: mode === 'brush' ? 'none' : mode === 'object' ? 'move' : view.zoom > 1 ? 'grab' : 'default' }}
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') zoomBy(1.25)
          else if (event.key === '-') zoomBy(0.8)
          else if (event.key === '0') setView({ zoom: 1, x: 0, y: 0 })
          else if (mode === 'object' && event.key.startsWith('Arrow')) { event.preventDefault(); onMove?.(event.key === 'ArrowLeft' ? -0.005 : event.key === 'ArrowRight' ? 0.005 : 0, event.key === 'ArrowUp' ? -0.005 : event.key === 'ArrowDown' ? 0.005 : 0) }
        }}
        onPointerDown={(event) => {
          if (event.button > 1) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const at = place(event)
          pointers.current.set(event.pointerId, at)
          last.current = gesture()
          if (mode === 'brush' && event.button === 0 && !event.altKey && pointers.current.size === 1) { painting.current = onPhoto(at); pad.begin(); pad.line(painting.current, painting.current, brush.size, brush.erase); drawMask.current() }
          // The second finger means zoom, so the first dot was not meant.
          else if (painting.current) { painting.current = null; pad.undo() }
        }}
        onPointerMove={(event) => {
          const at = place(event)
          if (mode === 'brush') setCursor(event.pointerType === 'touch' && !painting.current ? null : at)
          if (!pointers.current.has(event.pointerId)) return
          pointers.current.set(event.pointerId, at)
          if (painting.current) { const to = onPhoto(at); pad.line(painting.current, to, brush.size, brush.erase); painting.current = to; drawMask.current(); return }
          const now = gesture(), old = last.current
          last.current = now
          if (!now || !old) return
          const pinch = now.distance && old.distance ? now.distance / old.distance : 1
          if (mode === 'object' && event.buttons !== 4) { onMove?.((now.x - old.x) / (width * fit * view.zoom), (now.y - old.y) / (height * fit * view.zoom)); if (pinch !== 1) onScale?.(pinch); return }
          if (pinch !== 1) zoomBy(pinch, now)
          setView((view) => clamp({ ...view, x: view.x + now.x - old.x, y: view.y + now.y - old.y }))
        }}
        onPointerUp={(event) => release(event.pointerId)}
        onPointerCancel={(event) => release(event.pointerId)}
        onPointerLeave={() => setCursor(null)}>
        <div className="pointer-events-none absolute top-1/2 left-1/2 shadow-2xl" style={{ width: width * fit * view.zoom, height: height * fit * view.zoom, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)` }}>
          {shown && <img src={shown} alt={comparing ? t('原照片') : t('当前照片')} draggable={false} className="h-full w-full object-contain" />}
          {preview && !comparing && <Copy source={preview} className="absolute inset-0 h-full w-full" />}
          {showMask && !comparing && <MaskView pad={pad} onReady={(draw) => { drawMask.current = draw }} />}
        </div>
        {mode === 'brush' && cursor && <span className="pointer-events-none absolute top-1/2 left-1/2 rounded-full border-2 border-white mix-blend-difference" style={{ width: dot, height: dot, transform: `translate(-50%, -50%) translate(${cursor.x}px, ${cursor.y}px)` }} />}
      </div>
      <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-background/85 p-1 shadow-lg backdrop-blur">
        <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label={t('缩小图片')} disabled={view.zoom <= 1} onClick={() => zoomBy(0.8)}><MinusIcon /></Button>
        <span className="w-10 text-center text-xs tabular-nums">{Math.round(view.zoom * 100)}%</span>
        <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label={t('放大图片')} disabled={view.zoom >= MOST} onClick={() => zoomBy(1.25)}><PlusIcon /></Button>
        <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label={t('适应窗口')} title={t('适应窗口')} onClick={() => setView({ zoom: 1, x: 0, y: 0 })}><ScanIcon /></Button>
      </div>
      <Button variant="secondary" size="sm" aria-pressed={comparing} className="absolute bottom-2 left-2 min-h-10 rounded-full shadow-lg select-none" title={t('按住显示原照片')}
        onPointerDown={() => setComparing(true)} onPointerUp={() => setComparing(false)} onPointerLeave={() => setComparing(false)} onPointerCancel={() => setComparing(false)}
        onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') setComparing(true) }} onKeyUp={() => setComparing(false)} onBlur={() => setComparing(false)} onContextMenu={(event) => event.preventDefault()}>
        <EyeIcon /><span className="sr-only @lg:not-sr-only">{t('原照片')}</span>
      </Button>
      {children}
    </div>
  )
}
