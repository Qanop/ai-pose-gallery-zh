import { BrushIcon, FlipHorizontalIcon, MoveIcon, RotateCcwIcon } from 'lucide-react'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Field } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { softBorder } from '@/lib/editPicture'
import { goTo, type Ground, inFront, metersAt, type Order, setFollow, settle, shift, sizeAt, type Spot, startSpot, USUAL_GROUND, canFollow } from '@/lib/moveObject'
import { fromCanvas, maskCanvas, type Placed, placeObject, toCanvas } from '@/lib/pictureCanvas'
import type { Pixels } from '@/lib/roomCamera'
import type { Mask } from '@/lib/swapPicture'
import type { Lift } from '@/services/editPhoto'
import { changeLift, editWork, measureLift, pickUp, putBack, readLift, runEdit } from '@/store/editorStore'
import { spaceService, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { Bar } from './Bar'
import { Apply, BrushBar, Panel, Percent, Tabs, Wait } from './parts'
import { PREVIEW, type ToolProps, usePreview } from './tool'

const WHAT = [{ id: 'person', label: '人物' }, { id: 'paint', label: '我涂抹的东西' }] as const
const ORDERS: readonly { id: Order; label: string }[] = [{ id: 'depth', label: '按远近' }, { id: 'front', label: '最前面' }, { id: 'paint', label: '自己涂抹' }]
const ORDER_NOTES: Record<Order, string> = {
  depth: '比它更近的东西会自动挡住它。',
  front: '没有东西挡住它。',
  paint: '涂抹应该在它前面的东西，例如桌子或栏杆。',
}

/** Less than this share of it to see: it is behind something, not just partly covered. */
const LOST = 0.15
/** How much of its box a cut out thing fills. */
function filled(image: ImageBitmap): number {
  const canvas = new OffscreenCanvas(64, 64), pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(image, 0, 0, 64, 64)
  const { data } = pen.getImageData(0, 0, 64, 64)
  let sum = 0
  for (let i = 3; i < data.length; i += 4) sum += data[i]
  return sum / 255 / 4096
}

/** Where a spot is on the picture. */
function placedAt({ home }: Lift, ground: Ground, spot: Spot, width: number, height: number): Placed {
  const k = sizeAt(home, ground, spot)
  return { x: spot.x, y: spot.foot - (home.height * k) / 2, size: (Math.sqrt(home.width * width * home.height * height) / Math.max(width, height)) * k, angle: spot.angle, flip: spot.flip, behind: true, alpha: spot.alpha ?? 1 }
}

/** Picks up the person or a thing, to put it down somewhere else, larger or smaller. */
export function MoveTool(props: ToolProps) {
  const { step } = props
  return step.lift ? <PutDown key={`${step.id}|${step.lift}`} {...props} name={step.lift} /> : <PickUp key={step.id} {...props} />
}

function PickUp({ config, photo, step, cut, ready, pad, brush, setBrush, setMode }: ToolProps) {
  const [chosen, setWhat] = useState<(typeof WHAT)[number]['id']>('person')
  const what = cut === null ? 'paint' : chosen
  useSyncExternalStore(pad.subscribe, pad.snapshot)
  const busy = Boolean(useSpaceWork()[editWork.lift(step.id)])
  useEffect(() => { if (what !== 'paint' || busy) return; setMode('brush'); return () => setMode('move') }, [what, busy, setMode])
  const apply = () => { const paint = what === 'paint' ? pad.read() : null; void pickUp(config, photo, step, paint); if (paint) pad.finish() }
  const reason = !ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : what === 'paint' && pad.empty ? t('请先在照片上涂抹。') : what === 'person' && !cut ? t('正在抠出人物…') : undefined
  return (
    <Panel title={t('移动')} hint={t('拿起人物或一件东西，再放到别处：更大或更小，更近或更远，在前面或后面。')} action={<Apply label={t('拿起')} ai disabled={busy} reason={busy ? undefined : reason} onClick={apply} />}>
      {busy ? <Wait>{t('正在拿起，并补全后面的地方…')}</Wait> : (
        <>
          <Tabs label={t('移动什么')} options={cut === null ? WHAT.slice(1) : WHAT} value={what} onPick={setWhat} />
          <p className="text-sm text-pretty text-muted-foreground">{what === 'paint' ? t('大致涂抹整件东西，模型会找出准确的轮廓。') : t('模型先补全人物后面的地方，约半分钟。之后可以自由移动，不用再等。')}</p>
          {what === 'paint' && <BrushBar pad={pad} brush={brush} setBrush={setBrush} cut={null} />}
        </>
      )}
    </Panel>
  )
}

function PutDown({ config, photo, step, ready, pad, brush, setBrush, setMode, setPreview, setHandlers, name }: ToolProps & { name: string }) {
  const measuring = Boolean(useSpaceWork()[editWork.ground(name)])
  const canMeasure = useSpaceModel(config, 'surfaces')
  const [found, setFound] = useState<{ lift: Lift; image: ImageBitmap; plate: Pixels; fill: number }>()
  const [missing, setMissing] = useState(false)
  const [moved, setMoved] = useState<Spot | undefined>(step.spot)
  const [words, setWords] = useState('')
  const [blend, setBlend] = useState(true)
  const [painting, setPainting] = useState(false)
  const [lost, setLost] = useState(false)
  const strokes = useSyncExternalStore(pad.subscribe, pad.snapshot)
  useEffect(() => {
    if (measuring) return
    let current = true
    void readLift(name).then(async (lift) => {
      if (!lift) { if (current) setMissing(true); return }
      const { pixels } = await spaceService(), url = URL.createObjectURL(lift.plate)
      const [image, plate] = await Promise.all([createImageBitmap(lift.object), pixels(url, PREVIEW)]).finally(() => URL.revokeObjectURL(url))
      if (current) setFound({ lift, image, plate, fill: filled(image) })
    }).catch(() => { if (current) setMissing(true) })
    return () => { current = false }
  }, [name, measuring])
  const lift = found?.lift, unmeasured = Boolean(lift && lift.ground === undefined)
  useEffect(() => { if (unmeasured && canMeasure) void measureLift(config, name) }, [unmeasured, canMeasure]) // eslint-disable-line react-hooks/exhaustive-deps
  // The brush shows again what was painted before.
  useEffect(() => {
    if (!lift?.paint || step.spot?.order !== 'paint' || !pad.empty) return
    const { data, width, height } = lift.paint
    pad.fill({ data: Float32Array.from(data, (v) => v / 255), width, height }, false)
  }, [Boolean(lift)]) // eslint-disable-line react-hooks/exhaustive-deps

  const ground = lift?.ground ?? USUAL_GROUND, spot = lift && (moved ?? startSpot(lift.home, ground))
  const brushing = spot?.order === 'paint' && painting
  const change = (next: Partial<Spot>) => { if (lift && spot) setMoved(settle(lift.home, ground, { ...spot, ...next })) }
  useEffect(() => {
    if (!lift) return
    if (brushing) { setMode('brush'); return () => setMode('move') }
    const edit = (make: (old: Spot) => Spot) => setMoved((old) => make(old ?? startSpot(lift.home, ground)))
    setMode('object')
    setHandlers({ onMove: (dx, dy) => edit((old) => shift(lift.home, ground, old, dx, dy)), onScale: (factor) => edit((old) => settle(lift.home, ground, { ...old, scale: old.scale * factor })) })
    return () => { setMode('move'); setHandlers({}) }
  }, [lift, ground, brushing, setMode, setHandlers])

  const cover = (at: Spot): Mask | null => {
    if (at.order === 'paint') { const paint = pad.read(); return paint && softBorder(paint, 0.002) }
    return at.order === 'depth' && lift?.depths ? inFront(lift.depths, metersAt(ground, at.foot)) : null
  }
  const front = useMemo(() => { const mask = spot && cover(spot); return mask ? maskCanvas(mask) : null }, [lift, spot?.order, spot?.foot, ground, strokes]) // eslint-disable-line react-hooks/exhaustive-deps
  usePreview(setPreview, () => {
    // Until it moves, the finished photo itself is the truth.
    if (!found || !spot || !moved || moved === step.spot) { setLost(false); return null }
    const at = placedAt(found.lift, ground, spot, found.plate.width, found.plate.height), { montage, cover: seen } = placeObject(toCanvas(found.plate), found.image, front, at)
    const { home } = found.lift, k = sizeAt(home, ground, spot), whole = found.fill * home.width * home.height * k * k * at.alpha * seen.data.length
    const gone = seen.data.reduce((sum, v) => sum + v, 0) < whole * LOST
    setLost(gone)
    // Nobody finds what they cannot see.
    return gone ? placeObject(montage, found.image, null, { ...at, alpha: 0.35 }).montage : montage
  }, [found, moved, front, ground])

  const apply = () => {
    if (!found || !spot || !lift) return
    const hides = front, paint = spot.order === 'paint' ? pad.read() : null, { image } = found, say = words.trim()
    void runEdit(photo, [t('移动'), lift.person ? t('人物') : say || t('物体')].join(' · '), async () => {
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace'), url = URL.createObjectURL(lift.plate)
      const plate = await pixels(url).finally(() => URL.revokeObjectURL(url))
      const { montage, cover: seen } = placeObject(toCanvas(plate), image, hides, placedAt(lift, ground, spot, plate.width, plate.height))
      if (paint) await changeLift(name, { paint: { data: Uint8Array.from(paint.data, (v) => Math.round(v * 255)), width: paint.width, height: paint.height } })
      const made = { kind: 'move' as const, lift: name, spot, moved: lift.person, rebuilt: true }
      if (!blend || !ready) return { ...made, blob: await toPhoto(fromCanvas(montage)) }
      const { settleObject } = await import('@/services/editPhoto')
      return { ...made, blob: await settleObject(config, fromCanvas(montage), seen, lift.person, say) }
    })
    pad.finish()
  }
  const other = <Button size="sm" variant="ghost" className="min-h-9" onClick={() => void putBack(photo, step)}>{t('选择其他东西')}</Button>
  if (missing) return <Panel title={t('移动')} hint={t('拿起的东西已不在浏览器中。')}>{other}</Panel>
  if (!lift || !spot) return <Panel title={t('移动')}><Wait>{t('正在打开…')}</Wait></Panel>
  const { home } = lift, far = metersAt(ground, spot.foot), first = metersAt(ground, home.y + home.height), measured = Boolean(lift.ground)
  return (
    <Panel title={t('移动')} hint={t('在照片上拖动它，滚轮或双指改变大小。满意后重新生成光线与影子。')}
      action={<Apply label={blend && ready ? (step.spot ? t('重新生成') : t('在这里生成')) : t('放在这里')} ai={blend && ready} disabled={lost} reason={moved ? undefined : t('请先移动它。')} onClick={apply} />}>
      {measuring && <Wait>{t('正在测量空间…')}</Wait>}
      <div className="space-y-1.5">
        {spot.follow && !home.cut.bottom && Number.isFinite(far) && Number.isFinite(first) && (
          <Bar label={t('离相机')} value={Math.round(far * 20) / 20} min={Math.max(0.3, Math.round(first * 0.3 * 20) / 20)} max={Math.round(first * 6 * 20) / 20} step={0.05} reset={Math.round(first * 20) / 20}
            text={measured ? `${far.toFixed(1)} m` : `${(far / first).toFixed(1)}×`} typed={(v) => (measured ? v : v * first)} onChange={(meters) => setMoved(goTo(home, ground, spot, meters))} />
        )}
        <Percent label={t('大小')} value={Math.round(spot.scale * 100)} min={10} max={300} reset={100} onChange={(scale) => change({ scale: scale / 100 })} />
        <Percent label={t('旋转')} value={spot.angle} min={-180} max={180} unit="°" reset={0} onChange={(angle) => change({ angle })} />
      </div>
      {canFollow(home, ground) && !home.cut.bottom && <label className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{t('大小随距离变化')}<span className="block text-xs text-muted-foreground">{t('向上拖动会走远并变小，像真的站在地面上。')}</span></span><Switch checked={spot.follow} onCheckedChange={(follow) => setMoved(setFollow(home, ground, spot, follow))} /></label>}
      {home.cut.bottom && <p className="text-xs text-pretty text-muted-foreground">{t('照片没有拍到下面的部分，所以它留在下边缘。')}</p>}
      {home.cut.left !== home.cut.right && spot.order !== 'paint' && !spot.angle && <p className="text-xs text-pretty text-muted-foreground">{t('照片没有拍到它的一侧，所以它留在照片边缘。选择“自己涂抹”可以随意移动。')}</p>}
      <div className="space-y-2.5">
        <Tabs label={t('谁在前面')} options={ORDERS} value={spot.order} onPick={(order) => { change({ order }); setPainting(order === 'paint') }} />
        <p className="text-xs text-pretty text-muted-foreground">{t(ORDER_NOTES[spot.order])}</p>
        {lost && <p role="status" className="text-sm text-pretty text-amber-300">{t('它几乎被完全挡住了。把它移近一些，或选择“最前面”。')}</p>}
        {spot.order === 'paint' && (
          <>
            <Tabs label={t('鼠标')} options={[{ id: 'brush', label: '涂抹', icon: BrushIcon }, { id: 'move', label: '拖动', icon: MoveIcon }]} value={painting ? 'brush' : 'move'} onPick={(id) => setPainting(id === 'brush')} />
            {painting && <BrushBar pad={pad} brush={brush} setBrush={setBrush} cut={null} />}
          </>
        )}
      </div>
      {!lift.person && <Field label={t('这是什么（可留空）')} htmlFor="move-words"><Input id="move-words" value={words} placeholder={t('例如：木椅')} onChange={(event) => setWords(event.target.value)} /></Field>}
      {ready && <label className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{t('匹配光线与影子')}<span className="block text-xs text-muted-foreground">{t('模型画出影子并调整光线，像素来自原照片。')}</span></span><Switch checked={blend} onCheckedChange={setBlend} /></label>}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="ghost" className="min-h-9" aria-pressed={spot.flip} onClick={() => change({ flip: !spot.flip })}><FlipHorizontalIcon />{t('水平翻转')}</Button>
        <Button size="sm" variant="ghost" className="min-h-9" disabled={!moved} onClick={() => setMoved(step.spot)}><RotateCcwIcon />{t('重置')}</Button>
        {other}
      </div>
    </Panel>
  )
}
