import { LoaderCircleIcon, RotateCcwIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Slider } from '@/components/common/Slider'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { SceneItem } from '@/lib/photoshoot'
import type { Pixels } from '@/lib/roomCamera'
import { montage } from '@/lib/swapPicture'
import { type Adjust, NO_ADJUST } from '@/lib/swapPlan'
import type { CutPhoto, MeasuredPlace } from '@/services/swapPlace'
import { spaceService } from '@/store/spaceWork'
import { patchSwaps, readCut, type SwapPhoto, swapFile, useSwapImage } from '@/store/swapStore'
import type { ApiConfig } from '@/types/gallery'

const SIDE = 520
const signed = (value: number, digits: number, unit: string) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}${unit}`

const sliders = (): { key: keyof Adjust; label: string; min: number; max: number; step: number; text: (value: number) => string; flat?: boolean }[] => [
  { key: 'height', label: t('相机高度'), min: -1, max: 1.5, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
  { key: 'tilt', label: t('向下俯角'), min: -25, max: 25, step: 1, text: (v) => signed(v, 0, '°') },
  { key: 'turn', label: t('绕人物旋转'), min: -40, max: 40, step: 1, text: (v) => signed(v, 0, '°') },
  { key: 'distance', label: t('远近'), min: -1.5, max: 3, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
  { key: 'side', label: t('左右'), min: -1.5, max: 1.5, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
]

type Service = typeof import('@/services/swapPlace')
interface Loaded { key: string; service: Service; place: MeasuredPlace; cut: CutPhoto; picture: Pixels }

/** The photo in the new place before any image is generated. Moves at once with the sliders. */
export function PlacePreview({ config, photo, scene, adjust }: { config: ApiConfig; photo: SwapPhoto; scene: SceneItem; adjust: Adjust }) {
  const key = `${photo.id}|${scene.id}`
  const url = useSwapImage(swapFile.photo(photo.id))
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState<{ key: string; reason: string }>()
  const canvas = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!url || !photo.person) return
    let current = true
    void (async () => {
      const service = await import('@/services/swapPlace')
      const [place, cut, picture] = await Promise.all([service.measurePlace(config, scene), readCut(photo.id), spaceService().then(({ pixels }) => pixels(url, SIDE))])
      if (current && cut) setLoaded({ key, service, place, cut, picture })
    })().catch((error) => { if (current) setFailed({ key, reason: error instanceof Error ? error.message : String(error) }) })
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- other settings do not change the measurement
  }, [key, url, photo.person])
  const now = loaded?.key === key ? loaded : undefined
  const flat = now && !(now.place.space && now.cut.view)

  useEffect(() => {
    if (!now) return
    const frame = requestAnimationFrame(() => {
      const { picture, place, cut, service } = now
      const { width, height } = picture
      const { data } = montage(picture, cut.mask, service.viewPlace(place, cut.view, { from: 'scene', scene, words: '', adjust }, width, height))
      if (!canvas.current) return
      canvas.current.width = width
      canvas.current.height = height
      canvas.current.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [now, scene, adjust])

  const problem = failed?.key === key ? failed.reason : photo.person === false ? t('照片里没有找到人物') : undefined
  return (
    <div className="min-w-0 space-y-3">
      <div className="relative flex min-h-48 items-center justify-center overflow-hidden rounded-xl bg-background">
        {now ? <canvas ref={canvas} role="img" aria-label={t('预览：{name}', { name: scene.name })} className="block max-h-[520px] max-w-full object-contain" />
          : problem ? <p className="p-4 text-center text-sm text-muted-foreground">{t('预览失败：{reason}', { reason: problem })}</p>
            : <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />{photo.person ? t('正在测量空间…') : t('正在抠出人物…')}</p>}
        {now && <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-xs text-white">{t('粗略预览')}</span>}
      </div>
      {now && (
        <>
          <p className="text-xs text-muted-foreground">
            {flat ? t('无法计算这个背景的视角，请手动移动与缩放。') : now.cut.view!.measured ? t('背景已按照片的相机高度、俯角与距离调整。模糊处会在生成时补全。') : t('照片里看不到地面，相机高度是估计值。如果透视不对，请调整下面的滑块。')}
          </p>
          <div>
            {sliders().filter((slider) => !flat || slider.flat).map(({ key: name, label, min, max, step, text }) => <Slider key={name} label={label} value={adjust[name]} min={min} max={max} step={step} text={text(adjust[name])} onChange={(value) => void patchSwaps({ adjust: { ...adjust, [name]: value } })} />)}
          </div>
          {Object.values(adjust).some(Boolean) && <Button size="sm" variant="ghost" onClick={() => void patchSwaps({ adjust: NO_ADJUST })}><RotateCcwIcon />{t('恢复计算值')}</Button>}
        </>
      )}
    </div>
  )
}
