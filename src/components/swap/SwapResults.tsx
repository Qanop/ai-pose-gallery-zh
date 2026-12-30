import { DownloadIcon, LoaderCircleIcon, RefreshCwIcon, SunMediumIcon, Trash2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { ImageViewer } from '@/components/common/ImageViewer'
import { PickTile } from '@/components/common/PickTile'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { SceneItem } from '@/lib/photoshoot'
import { SAME_PERSON } from '@/lib/swapPlan'
import { useSpaceWork } from '@/store/spaceWork'
import { downloadSwap, lightSwap, makeSwap, removeSwap, type SwapPhoto, type SwapResult, swapFile, swapWork, useSwapImage } from '@/store/swapStore'
import type { ApiConfig } from '@/types/gallery'

function ResultTile({ result, photo, onOpen }: { result: SwapResult; photo?: SwapPhoto; onOpen: () => void }) {
  const url = useSwapImage(swapFile.shown(result.id), result.version)
  return (
    <PickTile label={t('打开：{name}', { name: result.name })} name={result.name} note={photo?.name} picked={false} onPick={onOpen} image={url || undefined} aspect="aspect-3/4">
      {result.same < SAME_PERSON && <span title={t('模型移动了人物，请检查轮廓边缘。')} className="absolute top-2 left-2 flex size-7 items-center justify-center rounded-full bg-amber-500 text-black"><TriangleAlertIcon className="size-4" /></span>}
    </PickTile>
  )
}

/** The finished picture with its photo beside it. The light on the person can still be changed. */
function ResultViewer({ config, results, photos, scenes, id, onOpen, ready }: { config: ApiConfig; results: SwapResult[]; photos: SwapPhoto[]; scenes: SceneItem[]; id: string; onOpen: (id: string | null) => void; ready: boolean }) {
  const at = results.findIndex((item) => item.id === id), result = results[at]
  const photo = photos.find((item) => item.id === result.photoId)
  const shown = useSwapImage(swapFile.shown(id), result.version), original = useSwapImage(swapFile.photo(result.photoId))
  const [before, setBefore] = useState(false)
  const [light, setLight] = useState(result.light)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(wait.current), [])
  const busy = Boolean(useSpaceWork()[swapWork.finish(id)])
  const { plan } = result
  const scene = plan.from === 'scene' ? scenes.find((item) => item.id === plan.scene.id) : undefined
  const step = (by: number) => onOpen(results[(at + by + results.length) % results.length].id)
  const [width, height] = photo ? [1000, Math.round((1000 * photo.height) / photo.width)] : [1000, 1333]
  return (
    <ImageViewer open onOpenChange={(open) => { if (!open) onOpen(null) }} title={result.name} subtitle={photo?.name}
      onPrevious={results.length > 1 ? () => step(-1) : undefined} onNext={results.length > 1 ? () => step(1) : undefined}
      side={original && <figure><img src={original} alt={t('原照片')} className="w-full rounded-lg" /><figcaption className="mt-1 hidden text-center text-xs text-muted-foreground sm:block">{t('原照片')}</figcaption></figure>}
      contentWidth={width} contentHeight={height} resetKey={id}
      actions={
        <>
          <Button variant="outline" className="min-h-11" aria-pressed={before} onClick={() => setBefore(!before)}>{before ? t('显示新背景') : t('显示原照片')}</Button>
          {(plan.from !== 'scene' || scene) && <Button variant="outline" className="min-h-11" disabled={!ready} onClick={() => { makeSwap(config, result.photoId, plan, result.name, scene); onOpen(null) }}><RefreshCwIcon />{t('再来一张')}</Button>}
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void downloadSwap(result, photo?.name ?? '')} title={t('下载原尺寸')}><DownloadIcon />{t('下载')}</Button>
          <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm" title={t('人物接受多少新环境的光与颜色')}>
            {busy ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <SunMediumIcon className="size-4" />}<span className="hidden lg:inline">{t('环境光')}</span>
            <input type="range" min={0} max={100} step={10} value={light} aria-label={t('人物接受多少新环境的光与颜色')} aria-valuetext={`${light}%`} className="w-24 accent-primary"
              // Afterwards the arrow keys move through the pictures again.
              onKeyDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.currentTarget.blur()}
              onChange={(e) => { const next = Number(e.target.value); setLight(next); clearTimeout(wait.current); wait.current = setTimeout(() => void lightSwap(result, next), 250) }} />
            <span className="w-9 text-right text-xs tabular-nums">{light}%</span>
          </label>
          <Button variant="ghost" size="icon" className="size-11" aria-label={t('删除：{name}', { name: result.name })} onClick={() => { onOpen(results.length > 1 ? results[(at + 1) % results.length].id : null); void removeSwap(result) }}><Trash2Icon /></Button>
        </>
      }>
      <img src={(before ? original : shown) || undefined} alt={before ? t('原照片') : result.name} draggable={false} className="h-full w-full object-contain" />
    </ImageViewer>
  )
}

export function SwapResults({ config, results, photos, scenes, ready }: { config: ApiConfig; results: SwapResult[]; photos: SwapPhoto[]; scenes: SceneItem[]; ready: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const making = useSpaceWork()[swapWork.make] ?? 0
  if (!results.length && !making) return null
  return (
    <Section id="swap-results" title={results.length ? t('成片（{n}）', { n: results.length }) : t('成片')} desc={t('点开可与原照片对比、调整人物身上的环境光，并下载原尺寸。')} className="@lg/section:grid-cols-1">
      <div className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @2xl/section:grid-cols-4">
        {Array.from({ length: making }, (_, i) => (
          <div key={i} className="flex aspect-3/4 flex-col items-center justify-center gap-2 rounded-xl bg-background p-3 text-center text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-6 animate-spin motion-reduce:animate-none" />{i === making - 1 ? t('正在更换背景…') : t('排队中')}
          </div>
        ))}
        {results.map((result) => <ResultTile key={result.id} result={result} photo={photos.find((photo) => photo.id === result.photoId)} onOpen={() => setOpen(result.id)} />)}
      </div>
      {open && results.some((result) => result.id === open) && <ResultViewer key={open} config={config} results={results} photos={photos} scenes={scenes} id={open} onOpen={setOpen} ready={ready} />}
    </Section>
  )
}
