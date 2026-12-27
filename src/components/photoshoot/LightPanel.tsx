import { Link } from '@tanstack/react-router'
import { BoxIcon, CheckIcon, Columns2Icon, Maximize2Icon, SunIcon, SunMediumIcon } from 'lucide-react'
import { useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { LightBall } from '@/components/light/LightBall'
import { LightCompare } from '@/components/light/LightCompare'
import { type LightOption, lightOptions } from '@/components/light/lightOptions'
import { LightStage } from '@/components/light/LightStage'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { patchSet, type PoseSet } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { useLightSetups } from '@/store/lightStore'
import { updatePhotoshoot } from '@/store/photoshootStore'

/** The light of every shot: a ready-made one, that of an own photo, or what the place and the style bring along. */
export function LightPanel({ set }: { set: PoseSet }) {
  const { state: setups } = useLightSetups()
  const [compared, setCompared] = useState<string | null>(null)
  const [built, setBuilt] = useState(false)
  const chosen = set.light?.id
  const lights = lightOptions(setups, set.light)
  const choose = (light?: LightOption) => void updatePhotoshoot((state) => patchSet(state, set.id, { light: light && { id: light.id, name: light.name, reading: light.reading } }))
  const tiles = (list: LightOption[]) => (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4 @md/section:grid-cols-3 @2xl/section:grid-cols-4">
      {list.map((light) => (
        <PickTile
          key={light.id}
          label={t('选用布光：{name}', { name: light.name })}
          name={light.name}
          note={light.effect}
          picked={light.id === chosen}
          onPick={() => choose(light.id === chosen ? undefined : light)}
          image={light.face ?? light.url}
          aspect="aspect-4/5"
          corner={<button type="button" aria-label={t('大图对比：{name}', { name: light.name })} title={t('大图对比')} onClick={() => setCompared(light.id)} className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/85"><Maximize2Icon className="size-4" /></button>}
        >
          <LightBall light={light.reading} className="absolute right-2 bottom-2 w-[30%] rounded-md shadow-md" />
        </PickTile>
      ))}
    </div>
  )
  const own = lights.filter((light) => light.own)
  const current = lights.find((light) => light.id === chosen)
  return (
    <Section
      id="shoot-light"
      step={3}
      title={t('布光')}
      desc={t('人物与姿势都相同，只有光不同。角落的灰球显示光与影落在哪里。')}
      className="@lg/section:grid-cols-1"
      actions={<><Button size="sm" onClick={() => setCompared(chosen ?? 'preset-window')}><Columns2Icon />{t('大图对比')}</Button><Button size="sm" variant="outline" asChild><Link to="/light"><SunIcon />{t('从照片读取布光')}</Link></Button></>}
    >
      <button type="button" aria-pressed={!chosen} onClick={() => choose()} className={cn('flex min-h-12 items-center gap-3 rounded-xl bg-background px-3 py-2 text-left text-sm ring-inset transition', chosen ? 'hover:ring-2 hover:ring-foreground/40' : 'ring-3 ring-emerald-500')}>
        {chosen ? <SunMediumIcon className="size-5 shrink-0 text-muted-foreground" /> : <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><CheckIcon className="size-4" strokeWidth={3} /></span>}
        <span className="min-w-0"><span className="block font-medium">{t('不设布光')}</span><span className="block text-xs text-muted-foreground">{t('光线由场景与画风决定')}</span></span>
      </button>
      {tiles(lights.filter((light) => !light.own))}
      {own.length > 0 && <><h3 className="text-sm font-medium">{t('来自我的照片')}</h3>{tiles(own)}</>}
      {current && (
        <div className="grid min-w-0 gap-3">
          <div><Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full py-1.5 text-left whitespace-normal" aria-expanded={built} onClick={() => setBuilt(!built)}><BoxIcon />{built ? t('收起立体布光图') : t('立体查看灯与器材：{name}', { name: current.name })}</Button></div>
          {built && <LightStage key={current.id} light={current.reading} surface="bg-background" />}
        </div>
      )}
      {compared && <LightCompare lights={lights} used={chosen} first={compared} onUse={choose} onClose={() => setCompared(null)} />}
    </Section>
  )
}
