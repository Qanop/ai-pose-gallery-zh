import { FlipHorizontalIcon, LoaderCircleIcon, RotateCcwIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { PicturePicker } from '@/components/light/PicturePicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { fromCanvas, maskCanvas, type Placed, placeObject, toCanvas } from '@/lib/pictureCanvas'
import { cn } from '@/lib/utils'
import { canFollow, type Home, type Spot, USUAL_GROUND } from '@/lib/moveObject'
import { runEdit, saveLift } from '@/store/editorStore'
import { spaceService } from '@/store/spaceWork'
import { Apply, Heading, Panel, Percent } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

interface Item { id: string; name: string; image: ImageBitmap; url: string; /** The picture as it was added. */ source: string }
/** Stays while the page is open, so an object can be used in several photos. */
let collected: Item[] = []
const START: Placed = { x: 0.5, y: 0.6, size: 0.35, angle: 0, flip: false, behind: false, alpha: 1 }

export function ObjectTool({ config, photo, url, cut, ready, setPreview, setMode, setHandlers }: ToolProps) {
  const [items, setItems] = useState(collected)
  const [chosen, setChosen] = useState<string>()
  const [placed, setPlaced] = useState(START)
  const [words, setWords] = useState('')
  const [blend, setBlend] = useState(true)
  const [cutting, setCutting] = useState(0)
  const item = items.find(({ id }) => id === chosen)
  const picture = usePixels(url, PREVIEW)
  const person = useMemo(() => (cut ? maskCanvas(cut.mask) : null), [cut])
  const change = (next: Partial<Placed>) => setPlaced((old) => ({ ...old, ...next }))
  usePreview(setPreview, () => (picture && item ? placeObject(toCanvas(picture), item.image, person, placed).montage : null), [picture, item, person, placed])
  useEffect(() => {
    if (!item) return
    setMode('object')
    setHandlers({
      onMove: (dx, dy) => setPlaced((old) => ({ ...old, x: Math.min(1.2, Math.max(-0.2, old.x + dx)), y: Math.min(1.2, Math.max(-0.2, old.y + dy)) })),
      onScale: (factor) => setPlaced((old) => ({ ...old, size: Math.min(2, Math.max(0.03, old.size * factor)) })),
    })
    return () => { setMode('move'); setHandlers({}) }
  }, [item, setMode, setHandlers])

  const save = async (name: string, blob: Blob, source: string, id: string = crypto.randomUUID()) => {
    const made: Item = { id, name, image: await createImageBitmap(blob), url: URL.createObjectURL(blob), source }
    collected = [made, ...collected.filter((old) => old.id !== id)]
    setItems(collected); setChosen(id)
    if (!items.some((old) => old.id === id)) setPlaced(START)
  }
  const add = async (name: string, source: string) => {
    setCutting((n) => n + 1)
    try {
      const { cutObject } = await import('@/services/editPhoto')
      const blob = await cutObject(config, source).catch(async (error) => {
        toast.error(t('抠出物体失败，图片按原样加入：{reason}', { reason: error instanceof Error ? error.message : String(error) }))
        return fetch(source).then((response) => response.blob())
      })
      await save(name, blob, source)
    } finally { setCutting((n) => n - 1) }
  }
  const apply = () => {
    if (!item) return
    const { image, name, url: own } = item, say = words.trim()
    void runEdit(photo, [t('添加'), say || name].join(' · '), async (full) => {
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace')
      const picture = await pixels(full), { montage, cover } = placeObject(toCanvas(picture), image, person, placed)
      const w = (placed.size * Math.max(picture.width, picture.height) * Math.sqrt(image.width / image.height)) / picture.width, h = (w * picture.width * image.height) / image.width / picture.height
      // Kept apart, so the Move tool can take it up again.
      const home: Home = { x: placed.x - w / 2, y: placed.y - h / 2, width: w, height: h, cut: { left: false, right: false, bottom: false } }
      const spot: Spot = { x: placed.x, foot: placed.y + h / 2, scale: 1, follow: canFollow(home, USUAL_GROUND), angle: placed.angle, flip: placed.flip, order: placed.behind ? 'depth' : 'front', alpha: placed.alpha }
      const [object, plate] = await Promise.all([own, full].map((address) => fetch(address).then((response) => response.blob())))
      const lift = await saveLift({ object, plate, home, person: false })
      if (!blend || !ready) return { kind: 'object', blob: await toPhoto(fromCanvas(montage)), rebuilt: true, lift, spot }
      const { blendObject } = await import('@/services/editPhoto')
      return { kind: 'object', blob: await blendObject(config, fromCanvas(montage), cover, say, placed.behind ? cut?.mask ?? null : null), rebuilt: true, lift, spot }
    })
    setChosen(undefined)
  }
  return (
    <Panel title={t('添加物体')} hint={t('加入道具、家具、植物或任何图片。背景会自动去掉，透明 PNG 保持原样。')}
      action={<Apply label={blend && ready ? t('融入照片') : t('粘贴到照片')} ai={blend && ready} reason={item ? undefined : t('请先加入一张图片。')} onClick={apply} />}>
      <div className="grid gap-2">
        <PhotoDrop large label={t('点击或拖入物体图片')} fallbackName={t('物体')} onAdd={({ name, url: source }) => add(name, source)} />
        <div><PicturePicker onPick={({ name, url: source }) => void add(name, source)} /></div>
      </div>
      {(items.length > 0 || cutting > 0) && (
        <div className="grid grid-cols-4 gap-2">
          {cutting > 0 && <span className="flex aspect-square items-center justify-center rounded-xl bg-background" role="status" aria-label={t('正在去掉背景…')}><LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" /></span>}
          {items.map(({ id, name, url: image }) => <button key={id} type="button" aria-pressed={id === chosen} aria-label={t('选用：{name}', { name })} title={name} onClick={() => { setChosen(id === chosen ? undefined : id) }} className={cn('aspect-square rounded-xl bg-background p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring', id === chosen && 'ring-4 ring-primary ring-inset')}><img src={image} alt="" className="h-full w-full object-contain" /></button>)}
        </div>
      )}
      {cutting > 0 && <p className="text-xs text-muted-foreground">{t('正在去掉背景…')}</p>}
      {item && (
        <>
          <div>
            <Heading>{t('位置与大小')}</Heading>
            <p className="mb-1 text-xs text-muted-foreground">{t('在照片上拖动物体，用滚轮或双指缩放。')}</p>
            <Percent label={t('大小')} value={Math.round(placed.size * 100)} min={3} max={200} onChange={(size) => change({ size: size / 100 })} />
            <Percent label={t('旋转')} value={placed.angle} min={-180} max={180} unit="°" onChange={(angle) => change({ angle })} />
            <Percent label={t('不透明度')} value={Math.round(placed.alpha * 100)} min={10} onChange={(alpha) => change({ alpha: alpha / 100 })} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" aria-pressed={placed.flip} onClick={() => change({ flip: !placed.flip })}><FlipHorizontalIcon />{t('水平翻转')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setPlaced(START)}><RotateCcwIcon />{t('重置')}</Button>
            </div>
          </div>
          {cut && <label className="flex min-h-9 items-center justify-between gap-3 text-sm">{t('放在人物后面')}<Switch checked={placed.behind} onCheckedChange={(behind) => change({ behind })} /></label>}
          {ready && <label className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{t('匹配光线与影子')}<span className="block text-xs text-muted-foreground">{t('模型让物体接受照片的光，并画出接触阴影。')}</span></span><Switch checked={blend} onCheckedChange={setBlend} /></label>}
          <Field label={t('这是什么（可留空）')} htmlFor="object-words"><Input id="object-words" value={words} placeholder={t('例如：木椅')} onChange={(event) => setWords(event.target.value)} /></Field>
          {item.source !== item.url && <Button size="sm" variant="ghost" onClick={() => void fetch(item.source).then((response) => response.blob()).then((blob) => save(item.name, blob, item.source, item.id))}>{t('保留它的背景')}</Button>}
        </>
      )}
    </Panel>
  )
}
