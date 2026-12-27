import { BoxIcon, CameraIcon, CheckIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { t } from '@/i18n'
import { lightPresets } from '@/lib/lightPresets'
import { DAYLIGHT, lightPattern, type LightSetup, patternText } from '@/lib/lightSetup'
import { activeSet, groupLight } from '@/lib/photoshoot'
import { setGroupLight, usePhotoshoot } from '@/store/photoshootStore'
import { LightBall } from './LightBall'
import { LightGuide } from './LightGuide'
import { LightStage } from './LightStage'

/** Lights that need no photo: how each is built, and a button that uses it in the burst. */
export function LightPresets({ onAdd, onZoom }: { onAdd: (setup: LightSetup) => void; onZoom: OpenZoom }) {
  const [shown, setShown] = useState<string | null>(null)
  const used = activeSet(usePhotoshoot().state)?.light?.id
  const presets = lightPresets()
  const urls = presets.map((preset) => preset.url)
  const open = presets.find((preset) => preset.id === shown)
  return (
    <Section title={t('现成布光')} desc={t('同一姿势、服装与房间，只有光不同。每种都附布光参数，包括灯、反光板与相机的位置。')} className="@lg/section:grid-cols-1">
      <div className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @2xl/section:grid-cols-4">
        {presets.map((preset) => (
          <div key={preset.id} className="min-w-0 space-y-1.5">
            <button type="button" aria-label={t('放大：{name}', { name: preset.name })} onClick={() => onZoom(preset.url, urls)} className="relative block aspect-4/5 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
              <img src={preset.face} alt="" loading="lazy" className="h-full w-full object-cover" />
              <LightBall light={preset.reading} className="absolute right-2 bottom-2 w-[30%] rounded-md shadow-md" />
            </button>
            <p className="text-sm font-medium">{preset.name}</p>
            <p className="min-h-8 text-xs text-muted-foreground">{preset.effect}</p>
            <div className="flex gap-1.5">
              <Button size="sm" variant={used === preset.id ? 'secondary' : 'default'} aria-pressed={used === preset.id} className="min-w-0 flex-1 px-2" onClick={() => void setGroupLight(used === preset.id ? undefined : groupLight(preset))}>
                {used === preset.id ? <CheckIcon /> : <CameraIcon />}<span className="truncate">{used === preset.id ? t('使用中') : t('用于连拍')}</span>
              </Button>
              <Button size="sm" variant="outline" className="shrink-0 px-2" title={t('怎样布置')} aria-label={t('怎样布置：{name}', { name: preset.name })} onClick={() => setShown(preset.id)}><BoxIcon />{t('立体')}</Button>
            </div>
          </div>
        ))}
      </div>
      <Dialog open={Boolean(open)} onOpenChange={(next) => { if (!next) setShown(null) }}>
        <DialogContent className="@container/section max-h-[88dvh] overflow-y-auto sm:max-w-4xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{open.name}</DialogTitle>
                <DialogDescription>{patternText(lightPattern(open.reading)).why}</DialogDescription>
              </DialogHeader>
              <div className="grid items-start gap-3 @lg/section:grid-cols-[200px_minmax(0,1fr)]">
                <img src={open.url} alt={open.name} className="max-h-72 w-full rounded-xl bg-muted object-contain" />
                <LightStage key={open.id} light={open.reading} />
              </div>
              <LightGuide light={open.reading} gear={DAYLIGHT.includes(open.reading.source) ? 'window' : 'lamp'} />
              <div><Button size="sm" variant="outline" onClick={() => { onAdd(open); setShown(null) }}><PlusIcon />{t('加入我的布光')}</Button></div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Section>
  )
}
