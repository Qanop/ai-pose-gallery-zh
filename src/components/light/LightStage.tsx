import { MinusIcon, PlusIcon } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { lightPlan } from '@/lib/lightPlan'
import { lightScene, type Measures, measure, type Shot, type StageItem } from '@/lib/lightScene'
import { DAYLIGHT, type Gear, type LightReading, mainSide } from '@/lib/lightSetup'
import { type Hit, hitAt, type Look, orbit, paintStage, throughCamera } from '@/lib/stageView'
import { cn } from '@/lib/utils'

type View = 'free' | 'top' | 'side' | 'camera'
/** From across the main light, so it does not hide the person. */
const looks = (light: LightReading): Record<Exclude<View, 'camera'>, Look> => {
  const side = mainSide(light), across = side > 0 !== Math.abs(side) > 100 ? -1 : 1
  return { free: { turn: 38 * across, tilt: 18, zoom: 1 }, top: { turn: 0, tilt: 90, zoom: 1 }, side: { turn: 90 * across, tilt: 3, zoom: 1 } }
}
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const direction = (deg: number) => (Math.abs(deg) < 10 ? t('正前方') : Math.abs(deg) > 170 ? t('正后方') : deg > 0 ? t('右侧 {deg}°', { deg }) : t('左侧 {deg}°', { deg: -deg }))
const steepness = (deg: number) => (Math.abs(deg) < 8 ? t('水平') : deg > 0 ? t('向下 {deg}°', { deg }) : t('向上 {deg}°', { deg: -deg }))
const meters = (m: number) => t('{m} 米', { m })

function gearText({ kind, boom }: StageItem): string {
  switch (kind) {
    case 'softbox': return boom ? t('柔光箱，装在悬臂或摇臂上') : t('柔光箱，装在灯架上')
    case 'head': return t('标准罩或蜂巢罩，装在灯架上')
    case 'window': return t('窗户')
    case 'sun': return t('直射阳光，从窗户照入')
    case 'flash': return t('相机上的闪光灯')
    case 'ring': return t('镜头周围的环形灯')
    case 'reflector': return t('反光板')
    case 'flag': return t('黑布或黑板')
    case 'camera': return t('相机，装在三脚架上')
  }
}

const DOTS: Record<StageItem['role'], string> = { main: 'bg-amber-400', fill: 'bg-zinc-300', rim: 'bg-sky-400', background: 'bg-violet-400', camera: 'bg-foreground' }

interface Props {
  light: LightReading
  gear?: Gear
  surface?: string
  /** Fills the middle of a stage. */
  tall?: boolean
  /** The lamp chosen elsewhere, for instance in the written settings. */
  role?: StageItem['role']
  onRole?: (role: StageItem['role']) => void
}

/** The set in 3D: drag to turn it, pick a lamp to see how high, how far and at which angle it stands. */
export function LightStage({ light, gear = DAYLIGHT.includes(light.source) ? 'window' : 'lamp', surface = 'bg-muted', tall, role, onRole }: Props) {
  const [shot, setShot] = useState<Shot>('half')
  const [view, setView] = useState<View>('free')
  const start = looks(light)
  const [look, setLook] = useState<Look>(start.free)
  const [picking, setPicking] = useState<string>()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const hits = useRef<Hit[]>([])
  const drag = useRef<{ x: number; y: number; look: Look; moved: boolean } | null>(null)

  const stage = useMemo(() => lightScene(light, gear, shot), [light, gear, shot])
  const mine = stage.items.find(({ id }) => id === picking)
  const picked = (mine && (!role || mine.role === role) ? mine : undefined) ?? stage.items.find((item) => item.role === (role ?? 'main')) ?? stage.items.find((item) => item.role === 'main')!
  const setChosen = (id: string) => { setPicking(id); const item = stage.items.find((one) => one.id === id); if (item) onRole?.(item.role) }
  const names = new Map(lightPlan(light).map(({ id, name }) => [id, name]))
  const name = (item: StageItem) => {
    if (item.role === 'rim') return t('轮廓光')
    if (item.role === 'background') return t('背景灯')
    return item.kind === 'flag' ? t('黑布') : item.kind === 'reflector' ? t('反光板') : names.get(item.role) ?? ''
  }
  const sun = picked.kind === 'sun'
  const numbers = measure(picked)
  const list = (item: StageItem, { side, height, away, tilt }: Measures): [string, string][] => [
    [t('方向'), direction(side)],
    ...(item.kind === 'sun' ? [] : [[t('离地高度'), meters(height)] as [string, string]]),
    [t('倾斜'), steepness(tilt)],
    ...(item.kind === 'sun' ? [] : [[t('离人物'), meters(away)] as [string, string]]),
  ]

  useEffect(() => {
    const element = canvas.current!
    const watch = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }))
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    const element = canvas.current, context = element?.getContext('2d')
    if (!element || !context || !size.width) return
    const sharp = Math.min(3, window.devicePixelRatio || 1)
    element.width = Math.round(size.width * sharp)
    element.height = Math.round(size.height * sharp)
    context.setTransform(sharp, 0, 0, sharp, 0, 0)
    const wide = size.width >= 440
    hits.current = paintStage(context, {
      stage, stops: light.stops, backdrop: light.backdrop, picked: picked.id, photo: view === 'camera', font: getComputedStyle(element).fontFamily,
      eye: view === 'camera' ? throughCamera(stage, size.width, size.height) : orbit(stage, look, size.width, size.height),
      labels: stage.items.map((item) => {
        const { side, height } = measure(item)
        return { id: item.id, name: name(item), ...(wide && item.kind !== 'sun' && { detail: `${meters(height)} · ${direction(side)}` }) }
      }),
      texts: { side: `${Math.abs(numbers.side)}°`, tilt: `${Math.abs(numbers.tilt)}°`, height: sun ? '' : meters(numbers.height), away: sun ? '' : meters(numbers.away) },
    })
  })

  const turn = (next: Partial<Look>) => {
    const from = view === 'camera' ? start.free : look
    setLook({ ...from, ...next })
    setView('free')
  }
  const show = (next: View) => { setView(next); if (next !== 'camera') setLook(start[next]) }
  const place = (e: PointerEvent) => { const box = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top } }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const held = drag.current
    if (!held) { e.currentTarget.style.cursor = view !== 'camera' && hitAt(hits.current, place(e).x, place(e).y) ? 'pointer' : 'grab'; return }
    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y]
    if (!held.moved && Math.hypot(dx, dy) < 5) return
    held.moved = true
    e.currentTarget.style.cursor = 'grabbing'
    turn({ turn: held.look.turn - dx * 0.5, tilt: limit(held.look.tilt + dy * 0.4, 2, 90), zoom: held.look.zoom })
  }
  const drop = (e: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current && !drag.current.moved && view !== 'camera') {
      const hit = hitAt(hits.current, place(e).x, place(e).y, 24)
      if (hit) setChosen(hit)
    }
    drag.current = null
  }
  const press = (e: KeyboardEvent) => {
    const step: Record<string, () => void> = {
      ArrowLeft: () => turn({ turn: look.turn - 10 }), ArrowRight: () => turn({ turn: look.turn + 10 }),
      ArrowUp: () => turn({ tilt: limit(look.tilt + 8, 2, 90) }), ArrowDown: () => turn({ tilt: limit(look.tilt - 8, 2, 90) }),
    }
    if (step[e.key]) { e.preventDefault(); step[e.key]() }
  }
  const zoom = (by: number) => turn({ zoom: limit(look.zoom * by, 0.8, 3.2) })

  const views: [View, string][] = [['free', t('立体')], ['top', t('从上方')], ['side', t('从侧面')], ['camera', t('相机画面')]]
  const toggle = 'min-h-9 rounded-md px-2.5 font-medium transition'
  const on = (active: boolean) => (active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')
  return (
    <figure className={cn('min-w-0', tall ? 'flex min-h-0 flex-1 flex-col' : cn('rounded-xl p-3', surface))}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div role="group" aria-label={t('视角')} className="grid w-full grid-cols-2 sm:flex sm:w-auto rounded-lg bg-card p-0.5 ring-1 ring-foreground/10">
          {views.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)} className={cn(toggle, on(view === id))}>{label}</button>)}
        </div>
        <div role="group" aria-label={t('画面范围')} className="grid w-full grid-cols-2 sm:flex sm:w-auto rounded-lg bg-card p-0.5 ring-1 ring-foreground/10">
          {([['half', t('半身')], ['full', t('全身')]] as [Shot, string][]).map(([id, label]) => <button key={id} type="button" aria-pressed={shot === id} onClick={() => setShot(id)} className={cn(toggle, on(shot === id))}>{label}</button>)}
        </div>
      </div>
      <div className={cn('relative overflow-hidden', tall ? 'h-[56dvh] rounded-2xl @3xl:h-auto @3xl:min-h-0 @3xl:flex-1' : 'rounded-lg')}>
        <canvas
          ref={canvas} role="img" tabIndex={0} aria-label={t('布光的立体图：{list}', { list: stage.items.map((item) => `${name(item)} ${list(item, measure(item)).map(([label, value]) => `${label} ${value}`).join(', ')}`).join('; ') })}
          className={cn('block w-full touch-pan-y outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset', tall ? 'absolute inset-0 h-full' : 'aspect-4/3 max-h-[62dvh] min-h-64')}
          onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, look: view === 'camera' ? start.free : look, moved: false } }}
          onPointerMove={move} onPointerUp={drop} onPointerCancel={() => { drag.current = null }} onKeyDown={press}
        />
        {view !== 'camera' && (
          <div className="absolute right-2 bottom-2 flex gap-1">
            <Button size="icon" variant="secondary" className="size-9" aria-label={t('缩小')} title={t('缩小')} onClick={() => zoom(1 / 1.25)}><MinusIcon /></Button>
            <Button size="icon" variant="secondary" className="size-9" aria-label={t('放大')} title={t('放大')} onClick={() => zoom(1.25)}><PlusIcon /></Button>
          </div>
        )}
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">{view === 'camera' ? t('相机看到的画面，光与影按布光计算。') : t('拖动可旋转，点灯或器材看它的位置。地面每格 1 米，人物高 1.70 米。')}</figcaption>
      <div role="group" aria-label={t('器材')} className="mt-3 flex flex-wrap gap-1.5">
        {stage.items.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === picked.id} onClick={() => setChosen(item.id)} className={cn('flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition', item.id === picked.id ? 'bg-primary text-primary-foreground' : 'bg-card ring-1 ring-foreground/10 hover:bg-accent')}>
            <span className={cn('size-2.5 rounded-full ring-1 ring-foreground/20', DOTS[item.role])} />{name(item)}
          </button>
        ))}
      </div>
      <div className="mt-3" aria-live="polite">
        <p className="text-sm">{gearText(picked)}</p>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {list(picked, numbers).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-base font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
      </div>
    </figure>
  )
}
