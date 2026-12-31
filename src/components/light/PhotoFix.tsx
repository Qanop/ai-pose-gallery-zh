import { LoaderCircleIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Slider } from '@/components/common/Slider'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type LightSetup, lightDifferences } from '@/lib/lightSetup'
import { applyEdit, type Edit } from '@/lib/photoLook'
import { cn } from '@/lib/utils'
import { patchLightSetup } from '@/store/lightStore'
import type { usePhotoFix } from './usePhotoFix'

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

type Fix = ReturnType<typeof usePhotoFix>

export function FixPicture({ fix: { photo, shown } }: { fix: Fix }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [before, setBefore] = useState(false)
  useEffect(() => {
    if (!photo || !shown || !canvas.current) return
    const { width, height } = photo.image
    canvas.current.width = width
    canvas.current.height = height
    const image = new ImageData(width, height)
    image.data.set(before ? photo.image.data : applyEdit(photo.image, shown).data)
    canvas.current.getContext('2d')!.putImageData(image, 0, 0)
  }, [photo, shown, before])
  return (
    <div className="relative flex min-h-[48dvh] flex-1 items-center justify-center overflow-hidden rounded-2xl bg-background @3xl:min-h-0">
      <canvas ref={canvas} role="img" aria-label={before ? t('修正前') : t('修正后')} className="absolute inset-0 h-full w-full object-contain" />
      {!(photo && shown) && <LoaderCircleIcon className="size-6 animate-spin text-primary motion-reduce:animate-none" />}
      <div role="group" aria-label={t('修正前与修正后')} className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-xl bg-black/75 p-1 text-white shadow-lg">
        {[true, false].map((value) => <button key={String(value)} type="button" aria-pressed={before === value} onClick={() => setBefore(value)} className={cn('min-h-9 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition outline-none focus-visible:ring-3 focus-visible:ring-ring', before === value ? 'bg-white/22' : 'text-white/70 hover:text-white')}>{value ? t('修正前') : t('修正后')}</button>)}
      </div>
    </div>
  )
}

/** What can be corrected on the photo, and what only another shot can change. */
export function FixPanel({ setup, mine, fix: { shown }, reading }: { setup: LightSetup; mine: NonNullable<LightSetup['mine']>; fix: Fix; reading: boolean }) {
  const change = (next: Partial<NonNullable<LightSetup['mine']>>) => void patchLightSetup(setup.id, (item) => (item.mine ? { ...item, mine: { ...item.mine, ...next } } : item))
  // A slider shows what is applied, so moving it means that value at the present strength.
  const move = (key: keyof Edit, value: number) => shown && change({ edit: { ...shown, [key]: value }, strength: 100 })
  const differences = setup.reading && mine.reading ? lightDifferences(setup.reading, mine.reading) : undefined
  return (
    <>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{t('后期可以修正')}</h3>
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
        <h3 className="text-sm font-medium">{t('需要重拍才能改变')}</h3>
        {reading ? <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />{t('正在解析光线…')}</p>
          : !differences ? <p className="mt-1 text-sm text-muted-foreground">{t('两张照片的光线都解析后，这里会列出差别。')}</p>
            : differences.length ? <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">{differences.map((text) => <li key={text}>{text}</li>)}</ul>
              : <p className="mt-1 text-sm text-muted-foreground">{t('布光已经很接近，后期修正就够了。')}</p>}
      </div>
      <div><Button size="sm" variant="ghost" className="bg-background" onClick={() => void patchLightSetup(setup.id, (item) => ({ ...item, mine: undefined }))}><Trash2Icon />{t('移除照片')}</Button></div>
    </>
  )
}
