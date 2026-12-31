import { CameraIcon, CheckIcon, LightbulbIcon } from 'lucide-react'
import { useState } from 'react'
import { focusDialog } from '@/components/common/focusDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { LightBall } from './LightBall'
import { LightMap } from './LightMap'
import { LightModel } from './LightModel'
import type { LightOption } from './lightOptions'
import { LightPlan } from './LightPlan'
import { LightStage } from './LightStage'

interface Props {
  lights: LightOption[]
  /** Id of the light in the burst. */
  used?: string
  /** The light to look at first. */
  first: string
  onUse: (light?: LightOption) => void
  onClose: () => void
}

/** Two lights next to each other, large enough to see what each one does. */
export function LightCompare({ lights, used, first, onUse, onClose }: Props) {
  const [pair, setPair] = useState<[string, string]>(() => {
    const other = [used, 'preset-even', 'preset-side'].find((id) => id && id !== first && lights.some((light) => light.id === id))
    return [other ?? first, first]
  })
  const [side, setSide] = useState<0 | 1>(1)
  const [close, setClose] = useState(true)
  const [plan, setPlan] = useState(false)
  const shown = pair.map((id) => lights.find((light) => light.id === id) ?? lights[0])
  const put = (id: string) => setPair(side === 0 ? [id, pair[1]] : [pair[0], id])
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent onOpenAutoFocus={focusDialog} className="@container/section flex max-h-[94dvh] flex-col gap-4 overflow-y-auto p-4 sm:max-w-5xl sm:p-6">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-base">{t('大图对比布光')}</DialogTitle>
          <DialogDescription>{t('先点一侧的大图，再从下面选要放进去的光。')}</DialogDescription>
        </DialogHeader>
        <div role="group" aria-label={t('画面范围')} className="grid w-fit grid-cols-2 rounded-lg bg-muted p-0.5 text-xs">
          {[true, false].map((value) => <button key={String(value)} type="button" aria-pressed={close === value} onClick={() => setClose(value)} className={cn('min-h-9 rounded-md px-3 font-medium transition', close === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{value ? t('脸与肩') : t('全身')}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {shown.map((light, i) => {
            const inUse = light.id === used
            return (
              <figure key={i} className="flex min-w-0 flex-col gap-3">
                <button type="button" aria-pressed={side === i} aria-label={t('更换这一侧：{name}', { name: light.name })} onClick={() => setSide(i as 0 | 1)} className={cn('relative block aspect-4/5 max-h-[52dvh] w-full overflow-hidden rounded-xl bg-muted transition', side === i ? 'ring-3 ring-foreground' : 'opacity-90 hover:opacity-100')}>
                  {light.url ? <img src={light.url} alt={light.name} className="h-full w-full object-contain" /> : <LightModel light={light.reading} shot={close ? 'close' : 'full'} className="h-full w-full" />}
                  <span className="absolute right-2 bottom-2 grid w-1/4 max-w-28 gap-1"><LightBall light={light.reading} className="w-full rounded-lg shadow-lg" /><LightMap light={light.reading} className="w-full rounded-lg shadow-lg" /></span>
                </button>
                <figcaption className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="font-medium">{light.name}</span>
                  <span className="flex-1 text-muted-foreground">{light.effect}</span>
                  <Button variant={inUse ? 'secondary' : 'default'} aria-pressed={inUse} className="h-auto min-h-10 whitespace-normal" onClick={() => onUse(inUse ? undefined : light)}>{inUse ? <CheckIcon /> : <CameraIcon />}{inUse ? t('使用中') : t('用于连拍')}</Button>
                </figcaption>
              </figure>
            )
          })}
        </div>
        <div className="flex shrink-0 items-start gap-2 overflow-x-auto pb-2">
          {lights.map((light) => {
            const on = light.id === shown[side].id
            return (
              <button key={light.id} type="button" aria-pressed={on} onClick={() => put(light.id)} className="w-20 shrink-0 text-left">
                <span className={cn('block aspect-4/5 overflow-hidden rounded-lg bg-muted ring-inset', on && 'ring-3 ring-foreground')}>{light.url ? <img src={light.url} alt="" className={cn('h-full w-full object-cover', on && 'opacity-80')} /> : <LightModel light={light.reading} className="h-full w-full" />}</span>
                <span className="mt-1 line-clamp-2 text-xs leading-tight">{light.name}</span>
              </button>
            )
          })}
        </div>
        <div>
          <Button variant="outline" size="sm" aria-expanded={plan} onClick={() => setPlan(!plan)}><LightbulbIcon />{plan ? t('收起布置方法') : t('怎样布置：{name}', { name: shown[side].name })}</Button>
        </div>
        {plan && <div className="grid gap-4"><LightStage key={shown[side].id} light={shown[side].reading} /><LightPlan light={shown[side].reading} /></div>}
      </DialogContent>
    </Dialog>
  )
}
