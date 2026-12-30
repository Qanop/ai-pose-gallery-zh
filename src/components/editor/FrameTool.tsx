import { CropIcon, ExpandIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import { FRAMES, frameBox, type FrameChoice } from '@/lib/frame'
import { toCanvas } from '@/lib/pictureCanvas'
import { runEdit } from '@/store/editorStore'
import { Apply, Chips, Panel, Percent, Tabs } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

const WAYS = [{ id: 'crop', label: '裁剪', icon: CropIcon }, { id: 'extend', label: '扩展画面', icon: ExpandIcon }] as const
const START: FrameChoice = { shape: 'same', extend: false, zoom: 100, x: 0.5, y: 0.5 }

export function FrameTool({ config, photo, step, url, ready, setPreview, setMode, setHandlers }: ToolProps) {
  const [choice, setChoice] = useState(START)
  const change = (next: Partial<FrameChoice>) => setChoice((old) => ({ ...old, ...next }))
  const picture = usePixels(url, PREVIEW)
  const box = frameBox(choice, step.width, step.height)
  const changed = box.width !== step.width || box.height !== step.height
  const { extend } = choice
  usePreview(setPreview, () => {
    if (!picture || !changed) return null
    const scale = picture.width / step.width, canvas = document.createElement('canvas')
    canvas.width = Math.round(box.width * scale); canvas.height = Math.round(box.height * scale)
    const pen = canvas.getContext('2d')!
    // What the model will draw.
    pen.fillStyle = '#3f3f46'; pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.strokeStyle = '#71717a'; pen.lineWidth = 3
    for (let x = -canvas.height; x < canvas.width; x += 26) { pen.beginPath(); pen.moveTo(x, canvas.height); pen.lineTo(x + canvas.height, 0); pen.stroke() }
    pen.drawImage(toCanvas(picture), -box.x * scale, -box.y * scale)
    return canvas
  }, [picture, choice, step.width, step.height])
  useEffect(() => {
    if (!changed) return
    setMode('object')
    // The photo follows the finger. `free` is how far it can move, in parts of the shown frame.
    const move = (at: number, by: number, free: number) => (Math.abs(free) < 0.001 ? at : Math.min(1, Math.max(0, at - by / free)))
    setHandlers({
      onMove: (dx, dy) => setChoice((old) => { const now = frameBox(old, step.width, step.height); return { ...old, x: move(old.x, dx, (step.width - now.width) / now.width), y: move(old.y, dy, (step.height - now.height) / now.height) } }),
      onScale: (factor) => setChoice((old) => ({ ...old, zoom: old.extend ? Math.min(60, Math.max(0, old.zoom - (factor - 1) * 40)) : Math.min(400, Math.max(100, old.zoom * factor)) })),
    })
    return () => { setMode('move'); setHandlers({}) }
  }, [changed, setMode, setHandlers, step.width, step.height])
  const apply = () => {
    void runEdit(photo, [t(extend ? '扩展画面' : '裁剪'), choice.shape === 'same' ? '' : choice.shape].filter(Boolean).join(' · '), async (full) => {
      const { reframe } = await import('@/services/editPhoto')
      return { kind: 'frame', blob: await reframe(config, full, box), moved: true }
    })
    setChoice({ ...START, extend, zoom: extend ? 0 : 100 })
  }
  return (
    <Panel title={t('画面')} hint={t('裁剪为社交媒体的比例，或让模型补画照片外面的部分。')}
      action={<Apply label={t(extend ? '扩展画面' : '裁剪')} ai={extend} reason={!changed ? t('请选择比例或移动滑块。') : extend && !ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : undefined} onClick={apply} />}>
      <Tabs label={t('画面')} options={WAYS} value={extend ? 'extend' : 'crop'} onPick={(id) => setChoice({ ...choice, extend: id === 'extend', zoom: id === 'extend' ? 0 : 100, x: 0.5, y: 0.5 })} />
      <Chips label={t('比例')} options={FRAMES} value={[choice.shape]} onPick={(shape) => change({ shape })} />
      {extend ? <Percent label={t('四周增加')} value={Math.round(choice.zoom)} max={60} onChange={(zoom) => change({ zoom })} /> : <Percent label={t('放大')} value={Math.round(choice.zoom)} min={100} max={400} onChange={(zoom) => change({ zoom })} />}
      {changed && <p className="text-xs text-muted-foreground">{t('在照片上拖动来选择位置。')}</p>}
      <p className="text-xs text-muted-foreground tabular-nums">{t('结果：{width} × {height} 像素', { width: box.width, height: box.height })}</p>
      {extend && <p className="text-xs text-muted-foreground">{t('斜线部分由模型绘制，照片本身不变。')}</p>}
    </Panel>
  )
}
