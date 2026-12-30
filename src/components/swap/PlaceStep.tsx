import { Link } from '@tanstack/react-router'
import { ImageIcon, ImagesIcon, type LucideIcon, SparklesIcon, SunIcon, TextCursorInputIcon } from 'lucide-react'
import { Field, Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import type { SceneItem } from '@/lib/photoshoot'
import { NO_ADJUST, PLACE_CHANGES, PLACE_IDEAS, type SwapPlan } from '@/lib/swapPlan'
import { cn } from '@/lib/utils'
import { patchSwaps, type SwapPhoto, type SwapState } from '@/store/swapStore'
import type { ApiConfig } from '@/types/gallery'
import { currentPlan } from './currentPlan'
import { PlacePreview } from './PlacePreview'

const SOURCES: { from: SwapPlan['from']; icon: LucideIcon; label: string; note: string }[] = [
  { from: 'scene', icon: ImagesIcon, label: '我的背景', note: '背景库里的照片，视角按人物照片调整' },
  { from: 'words', icon: TextCursorInputIcon, label: '文字描述', note: '圣诞客厅、雪中木屋、海滩，或自己写' },
  { from: 'same', icon: SunIcon, label: '原地变美', note: '同一个地方，晴天、有雪或更整洁' },
]

function Changes({ state, label, hint, placeholder }: { state: SwapState; label: string; hint: string; placeholder: string }) {
  const toggle = (id: string) => void patchSwaps({ changes: state.changes.includes(id) ? state.changes.filter((item) => item !== id) : [...state.changes, id] })
  return (
    <div className="grid gap-3">
      <div role="group" aria-label={label} className="grid gap-2">
        <p className="text-sm font-medium">{label}</p>
        <div className="flex flex-wrap gap-2">
          {PLACE_CHANGES.map(({ id, label: name }) => {
            const on = state.changes.includes(id)
            return <button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)} className={cn('min-h-10 rounded-full px-4 text-sm font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', on ? 'bg-primary text-primary-foreground' : 'bg-background text-foreground hover:bg-background/60')}>{t(name)}</button>
          })}
        </div>
      </div>
      <Field label={t('自己补充（可留空）')} htmlFor="swap-extra" hint={hint}>
        <Textarea id="swap-extra" rows={2} className="bg-background" value={state.extra} placeholder={placeholder} onChange={(e) => void patchSwaps({ extra: e.target.value })} />
      </Field>
    </div>
  )
}

export function PlaceStep({ config, state, scenes, photo, count, ready, onMake }: {
  config: ApiConfig; state: SwapState; scenes: SceneItem[]; photo?: SwapPhoto; count: number; ready: boolean
  onMake: (all: boolean) => void
}) {
  const scene = scenes.find(({ id }) => id === state.sceneId)
  const plan = currentPlan(state, scenes)
  const missing = !photo ? t('请先加入照片。') : photo.person === false ? t('照片里没有找到人物') : !plan ? (state.from === 'scene' ? t('请选择一个背景。') : state.from === 'words' ? t('请选择或描述一个地方。') : t('请选择要改变什么。')) : undefined
  return (
    <Section step={2} title={t('新的环境')} desc={t('光线与影子会随新环境调整。')} className="@lg/section:grid-cols-1">
      <div role="group" aria-label={t('新的环境')} className="grid gap-2 @lg/section:grid-cols-3">
        {SOURCES.map(({ from, icon: Icon, label, note }) => (
          <button key={from} type="button" aria-pressed={state.from === from} onClick={() => void patchSwaps({ from })}
            className={cn('flex min-w-0 items-start gap-3 rounded-xl p-3 text-left transition outline-none focus-visible:ring-3 focus-visible:ring-ring', state.from === from ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-background/60')}>
            <Icon className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0"><span className="block text-sm font-semibold">{t(label)}</span><span className="mt-0.5 block text-xs opacity-75">{t(note)}</span></span>
          </button>
        ))}
      </div>

      {state.from === 'scene' && (
        <div className={cn('grid min-w-0 items-start gap-5', scene && photo && ready && '@2xl/section:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]')}>
          <div className="grid min-w-0 gap-5">
            {scenes.length === 0 && <p className="text-sm text-muted-foreground">{t('背景库还是空的。先在那里加入一张背景照片。')}</p>}
            <div className="grid grid-cols-2 gap-3 @md/section:grid-cols-3">
              {scenes.map((item) => <PickTile key={item.id} label={t('选用场景：{name}', { name: item.name })} name={item.name} picked={item.id === state.sceneId} image={item.url} aspect="aspect-4/3" onPick={() => void patchSwaps({ sceneId: item.id, ...(item.id !== state.sceneId && { adjust: NO_ADJUST }) })} />)}
            </div>
            <div><Button size="sm" variant="outline" asChild><Link to="/backgrounds"><ImageIcon />{t('加入背景照片')}</Link></Button></div>
            <Changes state={state} label={t('同时改变这个地方（可选）')} hint={t('不选时，背景保持照片里的样子。')} placeholder={t('例如：桌上放一支蜡烛')} />
          </div>
          {scene && photo && ready && <PlacePreview config={config} photo={photo} scene={scene} adjust={state.adjust} />}
        </div>
      )}

      {state.from === 'words' && (
        <>
          <div className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @2xl/section:grid-cols-5">
            {PLACE_IDEAS.map(({ id, label }) => <PickTile key={id} label={t(label)} name={t(label)} picked={state.idea === id} image={`/img/place/${id}.webp`} aspect="aspect-4/5" onPick={() => void patchSwaps({ idea: state.idea === id ? undefined : id })} />)}
          </div>
          <Field label={state.idea ? t('自己补充（可留空）') : t('描述这个地方')} htmlFor="swap-words" hint={t('示例图只表示风格，每次生成的地方都不同。')}>
            <Textarea id="swap-words" rows={2} className="bg-background" value={state.words} placeholder={t('例如：有落地窗的白色房间，窗外下雪')} onChange={(e) => void patchSwaps({ words: e.target.value })} />
          </Field>
        </>
      )}

      {state.from === 'same' && <Changes state={state} label={t('变成什么样')} hint={t('地方、地平线与相机保持不变，可以同时选择多项。')} placeholder={t('例如：沙滩上没有垃圾，海水清澈')} />}

      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" className="min-h-11" disabled={Boolean(missing) || !ready} onClick={() => onMake(false)}><SparklesIcon />{t('更换背景')}</Button>
        {count > 1 && <Button size="lg" variant="outline" className="min-h-11" disabled={!plan || !ready} onClick={() => onMake(true)}>{t('用于全部 {n} 张照片', { n: count })}</Button>}
        {missing && <p className="text-sm text-muted-foreground">{missing}</p>}
      </div>
    </Section>
  )
}
