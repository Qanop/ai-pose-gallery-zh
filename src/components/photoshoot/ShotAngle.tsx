import { LoaderCircleIcon, RotateCcwIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { CameraGlobe } from '@/components/editor/CameraGlobe'
import { Percent } from '@/components/editor/parts'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { BodyReading } from '@/lib/bodyCamera'
import { drawFigure, type Joints } from '@/lib/bodyFigure'
import { patchPose, type PoseSet, setAllViews } from '@/lib/photoshoot'
import { bodyView, canTurnPose, MOST_POSE_TURN, type PoseView, SAME_VIEW } from '@/lib/poseView'
import { toCanvas } from '@/lib/pictureCanvas'
import { poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { LEAST_RISE, MOST_RISE } from '@/lib/shootAngle'
import { spaceService, useSpaceModel } from '@/store/spaceWork'
import { updatePhotoshoot } from '@/store/photoshootStore'
import type { ApiConfig, PoseItem } from '@/types/gallery'

interface Figure { joints: Joints; body: BodyReading }

/** The figure fills the card, on white, like every pose picture. */
function draw(canvas: HTMLCanvasElement, { joints, body }: Figure, view: PoseView) {
  const { figure } = drawFigure(joints, bodyView(body, view), 210, 280), { width, height, data } = figure
  let [left, right, top, bottom] = [width, 0, height, 0]
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue
    const x = ((i - 3) / 4) % width, y = Math.floor((i - 3) / 4 / width)
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1)
  }
  const context = canvas.getContext('2d')!, w = right - left, h = bottom - top
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (w <= 0) return
  const zoom = 0.9 * Math.min(canvas.width / w, canvas.height / h)
  context.imageSmoothingQuality = 'high'
  context.drawImage(toCanvas(figure), left, top, w, h, (canvas.width - w * zoom) / 2, (canvas.height - h * zoom) / 2, w * zoom, h * zoom)
}
function smallPicture(figure: Figure, view: PoseView): string {
  const canvas = document.createElement('canvas')
  canvas.width = 270
  canvas.height = 360
  draw(canvas, figure, view)
  return canvas.toDataURL('image/webp', 0.85)
}

/** Another camera for one pose: dragged over a globe, with the figure as that camera sees it. */
export function ShotAngle({ config, set, pose }: { config: ApiConfig; set: PoseSet; pose: PoseItem }) {
  const ready = useSpaceModel(config, 'body')
  const [view, setView] = useState<PoseView>(pose.view ?? SAME_VIEW)
  const [figure, setFigure] = useState<Figure | null>()
  const [state, setState] = useState<'' | 'reading' | 'failed'>('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const later = useRef<{ timer: number; save: () => void } | null>(null)
  const { turn, rise } = view, moved = Boolean(turn || rise)

  const save = (next: PoseView, from = figure) => {
    const chosen = next.turn || next.rise ? { turn: next.turn, rise: next.rise, ...(from && { url: smallPicture(from, next) }) } : undefined
    void updatePhotoshoot((all) => patchPose(all, set.id, pose.id, { view: chosen }))
  }
  // Reading a pose wakes the computer with ComfyUI, so it waits until somebody wants another angle.
  const read = () => {
    if (state === 'reading' || figure !== undefined || !ready) return
    setState('reading')
    spaceService().then(({ poseFigure }) => poseFigure(config, pose)).then(({ joints, body }) => { setFigure(joints && { joints, body }); setState('') }, () => setState('failed'))
  }
  const change = (next: Partial<PoseView>) => {
    const now = { turn, rise, ...next }
    setView(now)
    read()
    // The numbers are saved once the hand rests.
    if (later.current) clearTimeout(later.current.timer)
    const run = () => { later.current = null; save(now) }
    later.current = { timer: window.setTimeout(run, 200), save: run }
  }
  useEffect(() => () => { if (later.current) { clearTimeout(later.current.timer); later.current.save() } }, [])
  const known = useEffectEvent(() => { if (figure && moved && !later.current) save(view) })
  useEffect(() => { known() }, [figure])
  // An angle that came from "use for all poses" has no picture yet.
  const missing = useEffectEvent(() => { if (moved && !pose.view?.url) read() })
  useEffect(() => { if (!ready) return; const timer = setTimeout(missing); return () => clearTimeout(timer) }, [ready])
  useEffect(() => {
    if (!figure || !moved) return
    const frame = requestAnimationFrame(() => { if (canvas.current) draw(canvas.current, figure, { turn, rise }) })
    return () => cancelAnimationFrame(frame)
  }, [figure, moved, turn, rise])

  if (!canTurnPose(pose)) return null
  const live = Boolean(figure) && moved
  return (
    <section>
      <h3 className="text-sm font-medium">{t('拍摄角度')}</h3>
      <p className="mt-1 mb-2.5 text-xs text-pretty text-muted-foreground">{ready || moved ? t('拖动地球仪上的相机，绕着人物移动。姿势保持不变。') : t('需要本地 ComfyUI 与 SAM 3D Body 模型。')}</p>
      <fieldset disabled={!ready && !moved} className="disabled:pointer-events-none disabled:opacity-40">
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-2.5">
          <CameraGlobe turn={turn} rise={rise} most={MOST_POSE_TURN} onChange={(side, height) => change({ turn: side, rise: height })} />
          <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-white">
            {live
              ? <canvas ref={canvas} width={270} height={360} role="img" aria-label={t('从这个角度看到的姿势')} className="h-full w-full" />
              : <img src={referenceImageUrl((moved && pose.view?.url) || poseThumbPath(pose))} alt="" className="h-full w-full object-contain" />}
            {state && <p role="status" className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-md bg-black/75 px-1.5 py-1 text-center text-[0.6875rem] text-white">{state === 'reading' ? <><LoaderCircleIcon className="size-3 shrink-0 animate-spin motion-reduce:animate-none" />{t('读取姿势…')}</> : t('没有预览')}</p>}
          </div>
        </div>
        <div className="mt-2">
          <Percent label={t('左右')} value={turn} min={-MOST_POSE_TURN} max={MOST_POSE_TURN} unit="°" onChange={(next) => change({ turn: next })} />
          <Percent label={t('上下')} value={rise} min={LEAST_RISE} max={MOST_RISE} unit="°" onChange={(next) => change({ rise: next })} />
        </div>
      </fieldset>
      {set.sceneImage?.space && set.realSize !== false && moved && <p className="mt-2 text-xs text-pretty text-muted-foreground">{t('场景也会从这个角度重画，照片中看不到的地方由模型补全。30° 以内效果最好。')}</p>}
      {moved && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" className="min-h-9 bg-background" onClick={() => change(SAME_VIEW)}><RotateCcwIcon />{t('重置')}</Button>
          {set.poses.length > 1 && <Button size="sm" variant="ghost" className="min-h-9 bg-background" onClick={() => void updatePhotoshoot((all) => setAllViews(all, set.id, view))}>{t('用于全部姿势')}</Button>}
        </div>
      )}
    </section>
  )
}
