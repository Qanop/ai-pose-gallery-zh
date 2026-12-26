import { DownloadIcon, LoaderCircleIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type LightSetup, lightDifferences } from '@/lib/lightSetup'
import { toast } from '@/lib/notifications'
import { applyEdit, type Edit, type Look, measureLook, scaleEdit, suggestEdit } from '@/lib/photoLook'
import { patchLightSetup } from '@/store/lightStore'
import { spaceService } from '@/store/spaceWork'

const PREVIEW = 900

const sliders = (): { key: keyof Edit; label: string; max: number; step: number }[] => [
  { key: 'exposure', label: t('曝光'), max: 2, step: 0.05 },
  { key: 'contrast', label: t('对比度'), max: 100, step: 1 },
  { key: 'highlights', label: t('高光'), max: 100, step: 1 },
  { key: 'shadows', label: t('阴影'), max: 100, step: 1 },
  { key: 'temperature', label: t('色温'), max: 100, step: 1 },
  { key: 'tint', label: t('色调'), max: 100, step: 1 },
  { key: 'saturation', label: t('饱和度'), max: 100, step: 1 },
]

const signed = (value: number, digits = 0) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}`

function usePixels(url: string | undefined) {
  const [found, setFound] = useState<{ url: string; image: ImageData; look: Look }>()
  useEffect(() => {
    let current = true
    if (url) void spaceService().then(({ pixels }) => pixels(url, PREVIEW)).then((image) => { if (current) setFound({ url, image, look: measureLook(image) }) }).catch(() => {})
    return () => { current = false }
  }, [url])
  return found?.url === url ? found : undefined
}

async function download(url: string, edit: Edit, name: string) {
  const { pixels } = await spaceService()
  const { data, width, height } = applyEdit(await pixels(url), edit)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = new ImageData(width, height)
  image.data.set(data)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.95) })
  if (!blob) throw new Error('No image')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'photo'}.jpg`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** The own photo with calculated corrections, and what only another shot can change. */
export function PhotoFix({ setup, reading }: { setup: LightSetup; reading: boolean }) {
  const mine = setup.mine!
  const goalLook = usePixels(setup.url)
  const photo = usePixels(mine.url)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [before, setBefore] = useState(false)
  const [saving, setSaving] = useState(false)
  const [mineFace, goalFace] = [mine.reading?.face, setup.reading?.face]
  const suggested = useMemo(() => (photo && goalLook ? suggestEdit(photo.look, goalLook.look, mineFace !== undefined && goalFace !== undefined ? { mine: mineFace, goal: goalFace } : undefined) : undefined), [photo, goalLook, mineFace, goalFace])
  const edit = mine.edit ?? suggested
  const shown = useMemo(() => edit && scaleEdit(edit, mine.strength), [edit, mine.strength])

  useEffect(() => {
    if (!photo || !shown || !canvas.current) return
    const { width, height } = photo.image
    canvas.current.width = width
    canvas.current.height = height
    const image = new ImageData(width, height)
    image.data.set(before ? photo.image.data : applyEdit(photo.image, shown).data)
    canvas.current.getContext('2d')!.putImageData(image, 0, 0)
  }, [photo, shown, before])

  const change = (next: Partial<NonNullable<LightSetup['mine']>>) => void patchLightSetup(setup.id, (item) => (item.mine ? { ...item, mine: { ...item.mine, ...next } } : item))
  // A slider shows what is applied, so moving it means that value at the present strength.
  const move = (key: keyof Edit, value: number) => shown && change({ edit: { ...shown, [key]: value }, strength: 100 })
  const differences = setup.reading && mine.reading ? lightDifferences(setup.reading, mine.reading) : undefined

  return (
    <div className="grid min-w-0 gap-4 @xl/section:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <div className="relative overflow-hidden rounded-xl bg-muted">
          <canvas ref={canvas} role="img" aria-label={before ? t('修正前') : t('修正后')} className="block max-h-[560px] w-full object-contain" />
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-xs text-white">{before ? t('修正前') : t('修正后')}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" aria-pressed={before} onClick={() => setBefore(!before)}>{before ? t('显示修正后') : t('显示修正前')}</Button>
          <Button size="sm" disabled={!shown || saving} onClick={() => {
            setSaving(true)
            void download(mine.url, shown!, `${setup.name} fix`).catch((error) => toast.error(t('下载失败：{reason}', { reason: error instanceof Error ? error.message : String(error) }))).finally(() => setSaving(false))
          }}>{saving ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <DownloadIcon />}{t('下载修正后的照片')}</Button>
          <Button size="sm" variant="ghost" onClick={() => void patchLightSetup(setup.id, (item) => ({ ...item, mine: undefined }))}><Trash2Icon />{t('移除照片')}</Button>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">{t('后期可以修正')}</h4>
            {mine.edit && <Button size="sm" variant="ghost" onClick={() => change({ edit: undefined, strength: 80 })}><RotateCcwIcon />{t('恢复计算值')}</Button>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('数值按参考照片的明暗与颜色算出，可直接调整；在其他修图软件中可作为起点。')}</p>
          {shown ? (
            <div className="mt-2 grid gap-x-3">
              <Slider label={t('强度')} value={mine.strength} min={0} max={100} step={5} text={`${mine.strength}%`} onChange={(strength) => change({ strength })} />
              {sliders().map(({ key, label, max, step }) => <Slider key={key} label={label} value={shown[key]} min={-max} max={max} step={step} text={signed(shown[key], key === 'exposure' ? 2 : 0)} onChange={(value) => move(key, value)} />)}
            </div>
          ) : <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />{t('正在计算…')}</p>}
        </div>
        <div>
          <h4 className="text-sm font-semibold">{t('需要重拍才能改变')}</h4>
          {reading ? <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />{t('正在解析光线…')}</p>
            : !differences ? <p className="mt-1 text-sm text-muted-foreground">{t('两张照片的光线都解析后，这里会列出差别。')}</p>
              : differences.length ? <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">{differences.map((text) => <li key={text}>{text}</li>)}</ul>
                : <p className="mt-1 text-sm text-muted-foreground">{t('布光已经很接近，后期修正就够了。')}</p>}
        </div>
      </div>
    </div>
  )
}

function Slider({ label, value, min, max, step, text, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (value: number) => void }) {
  return (
    <label className="grid min-h-9 grid-cols-[6.5rem_minmax(0,1fr)_3.25rem] items-center gap-3 text-sm">
      <span className="truncate">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} className="h-9 min-w-0 accent-primary" />
      <span className="text-right text-xs tabular-nums text-muted-foreground">{text}</span>
    </label>
  )
}
