import { RotateCcwIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import type { Box } from '@/lib/editPicture'
import type { Pixels } from '@/lib/roomCamera'
import type { Mask } from '@/lib/swapPicture'
import { toCanvas } from '@/lib/pictureCanvas'
import { lensFrame, type PhotoScene, SAME_ANGLE, type ShootAngle, viewPhoto } from '@/lib/shootAngle'
import { personOf, runEdit } from '@/store/editorStore'
import { useSpaceModel } from '@/store/spaceWork'
import { Bar } from './Bar'
import { CameraGlobe } from './CameraGlobe'
import { Apply, Heading, Panel, Percent, Wait } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

/** Every movement calculates the whole view again. */
const SIDE = 440
const LENSES = [24, 35, 50, 85, 120, 200] as const
const LEAST = 14, MOST = 240, STEPS = 200
/** Equal steps feel equal only when each is the same factor. */
const toStep = (lens: number) => Math.round((Math.log(lens / LEAST) / Math.log(MOST / LEAST)) * STEPS)
const fromStep = (step: number) => Math.round(LEAST * (MOST / LEAST) ** (step / STEPS))
const near = (a: number, b: number) => Math.abs(a - b) < 0.5

/** The top of the head, as a share of the height. */
function headAt({ data, width, height }: Mask): number {
  const first = data.findIndex((v) => v > 0.5)
  return first < 0 ? 0 : Math.floor(first / width) / height
}
/** A closer lens looks at the face, not at the belt. */
function aimed(scene: PhotoScene, angle: ShootAngle, mask: Mask, width: number, height: number): ShootAngle {
  const frame = lensFrame(scene.space, { ...SAME_ANGLE, lens: angle.lens }, width, height)
  if (!frame || angle.follow || frame.height >= height) return angle
  return { ...angle, lift: Math.max(0, (frame.y - (headAt(mask) * height - frame.height * 0.12)) / frame.height) }
}
function cutOut(photo: Pixels, { x, y, width, height }: Box, full: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), scale = photo.width / full
  canvas.width = photo.width
  canvas.height = Math.round((photo.width * height) / width)
  canvas.getContext('2d')!.drawImage(toCanvas(photo), x * scale, y * scale, width * scale, height * scale, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function AngleTool({ config, photo, step, url, cut, ready, setPreview, setMode, setHandlers }: ToolProps) {
  const canRead = useSpaceModel(config, 'surfaces')
  const [wanted, setAngle] = useState<ShootAngle>(SAME_ANGLE)
  const [placed, setPlaced] = useState(false)
  const [drawn, setDrawn] = useState(true)
  const [found, setFound] = useState<{ key: string; scene?: PhotoScene; failed?: string }>()
  const change = (next: Partial<ShootAngle>) => setAngle((old) => ({ ...old, ...next }))
  const picture = usePixels(url, SIDE), sharp = usePixels(url, PREVIEW), mask = cut?.mask ?? null
  const key = `${step.surfaces}|${mask ? 1 : 0}`
  useEffect(() => {
    if (!canRead || cut === undefined || !url) return
    let current = true
    void import('@/services/editPhoto').then(({ readPhotoScene }) => readPhotoScene(config, step.surfaces, url, mask)).then((scene) => { if (current) setFound({ key, scene }) })
      .catch((error) => { if (current) setFound({ key, failed: error instanceof Error ? error.message : String(error) }) })
    return () => { current = false }
  }, [canRead, key, url, cut === undefined]) // eslint-disable-line react-hooks/exhaustive-deps
  const scene = found?.key === key ? found.scene : undefined
  const angle = useMemo(() => (scene && mask && !placed ? aimed(scene, wanted, mask, step.width, step.height) : wanted), [scene, mask, placed, wanted, step.width, step.height])
  const own = scene ? Math.round(scene.space.lens) : 0
  const lens = angle.lens || own
  const changed = Boolean(angle.turn || angle.rise || angle.side || angle.lift || (angle.lens && !near(angle.lens, own)))
  const frame = useMemo(() => (scene ? lensFrame(scene.space, angle, step.width, step.height) : null), [scene, angle, step.width, step.height])
  const small = frame && changed && Math.max(frame.width, frame.height) < 1000 && frame.width <= step.width
  const inside = frame && frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= step.width && frame.y + frame.height <= step.height
  usePreview(setPreview, () => (!scene || !changed ? null : inside && sharp ? cutOut(sharp, frame, step.width) : picture ? toCanvas(viewPhoto(scene, picture, angle, scene.size)) : null), [scene, picture, sharp, angle, changed])
  useEffect(() => {
    if (!changed) return
    setMode('object')
    setHandlers({ onMove: (dx, dy) => { setPlaced(true); setAngle({ ...angle, side: Math.min(1, Math.max(-1, angle.side - dx)), lift: Math.min(1, Math.max(-1, angle.lift + dy)) }) } })
    return () => { setMode('move'); setHandlers({}) }
  }, [changed, angle, setMode, setHandlers])

  const reset = () => { setAngle(SAME_ANGLE); setPlaced(false) }
  const apply = () => {
    if (!scene) return
    const signed = (v: number) => `${v > 0 ? '+' : ''}${v}°`
    const name = [t('机位'), angle.turn ? `↔ ${signed(angle.turn)}` : '', angle.rise ? `↕ ${signed(angle.rise)}` : '', angle.lens ? `${angle.lens} mm` : ''].filter(Boolean).join(' ')
    void runEdit(photo, name, async (full, from) => {
      const { changeAngle, readPhotoScene } = await import('@/services/editPhoto')
      const person = await personOf(config, from)
      return { kind: 'angle', blob: await changeAngle(config, full, await readPhotoScene(config, from.surfaces, full, person), angle, drawn), moved: true }
    })
    reset()
  }
  return (
    <Panel title={t('拍摄机位')} hint={t('照片被测量成立体空间，相机可以绕着人物移动。先看粗略预览，再由模型补全第一台相机看不到的地方。')}
      action={<Apply label={t('从这个机位拍摄')} ai reason={!ready || !canRead ? t('需要 ComfyUI、FLUX.2 klein 与 MoGe 2。') : found?.failed ? t('预览失败：{reason}', { reason: found.failed }) : !scene ? t('正在测量空间…') : !changed ? t('请移动相机或更换镜头。') : undefined} onClick={apply} />}>
      {canRead && !scene && !found?.failed && <Wait>{t('正在测量空间…')}</Wait>}
      <div>
        <Heading>{t('拖动相机')}</Heading>
        <CameraGlobe turn={angle.turn} rise={angle.rise} onChange={(turn, rise) => change({ turn, rise })} />
        <div className="mt-2">
          <Percent label={t('左右')} value={angle.turn} min={-60} max={60} unit="°" onChange={(turn) => change({ turn })} />
          <Percent label={t('上下')} value={angle.rise} min={-30} max={50} unit="°" onChange={(rise) => change({ rise })} />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t('30° 以内效果最好。更远时，模型要猜出更多看不到的部分。')}</p>
      </div>
      {scene && (
        <div>
          <Heading>{t('镜头')}</Heading>
          <Bar label={t('焦距')} value={toStep(lens)} min={0} max={STEPS} step={1} text={`${lens} mm`} reset={toStep(own)} typed={toStep} onChange={(at) => change({ lens: fromStep(at) })} />
          <div role="group" aria-label={t('镜头')} className="mt-1 flex flex-wrap gap-1.5">
            {LENSES.map((value) => <Button key={value} size="sm" variant={near(lens, value) ? 'default' : 'outline'} aria-pressed={near(lens, value)} className="min-h-9 rounded-full tabular-nums" onClick={() => change({ lens: value })}>{value}</Button>)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t('这张照片约为 {lens} mm（估计值，全画幅）。', { lens: own })}</p>
          <label className="mt-2 flex min-h-9 items-center justify-between gap-3 text-sm"><span>{t('人物大小不变')}<span className="block text-xs text-muted-foreground">{t('相机随镜头后退或靠近：长焦让背景更近、脸更自然。')}</span></span><Switch checked={angle.follow} onCheckedChange={(follow) => change({ follow })} /></label>
          {small && <label className="mt-2 flex min-h-9 items-center justify-between gap-3 text-sm"><span>{t('由模型补充细节')}<span className="block text-xs text-muted-foreground">{t('放大后只剩 {width} × {height} 像素。关闭时只裁剪。', { width: frame.width, height: frame.height })}</span></span><Switch checked={drawn} onCheckedChange={setDrawn} /></label>}
        </div>
      )}
      {changed && <p className="text-xs text-muted-foreground">{t('在照片上拖动来选择位置。')}</p>}
      {changed && <Button size="sm" variant="ghost" onClick={reset}><RotateCcwIcon />{t('重置')}</Button>}
    </Panel>
  )
}
