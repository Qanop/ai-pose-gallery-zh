import { DicesIcon, PlusIcon, SparklesIcon, WandSparklesIcon, XIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { MAGIC_IDEAS } from '@/lib/editPrompts'
import { drawEffects, type Effect, EFFECT_LOOKS, type EffectId, EFFECTS, newEffect } from '@/lib/effects'
import { fromCanvas, maskCanvas, toCanvas } from '@/lib/pictureCanvas'
import { personOf, runEdit } from '@/store/editorStore'
import { spaceService } from '@/store/spaceWork'
import { LoraFold } from './LoraFold'
import { Apply, Chips, Color, DrawnTile, Heading, Panel, Percent, Tabs } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

const WAYS = [{ id: 'now', label: '即时特效', icon: WandSparklesIcon }, { id: 'drawn', label: 'AI 绘制', icon: SparklesIcon }] as const
const IDS = Object.keys(EFFECTS) as EffectId[]
/** These have nothing to work on without a person. */
const NEEDS_PERSON: EffectId[] = ['aura', 'blur', 'dim']

export function EffectsTool(props: ToolProps) {
  const [way, setWay] = useState<(typeof WAYS)[number]['id']>('now')
  const tabs = <Tabs label={t('特效')} options={WAYS} value={way} onPick={setWay} />
  return way === 'now' ? <InstantEffects {...props} tabs={tabs} /> : <DrawnEffects {...props} tabs={tabs} />
}

function InstantEffects({ photo, url, cut, setPreview, tabs }: ToolProps & { tabs: React.ReactNode }) {
  const [list, setList] = useState<Effect[]>([])
  const [chosen, setChosen] = useState<string>()
  const picture = usePixels(url, PREVIEW), small = usePixels(url, 200)
  const person = useMemo(() => (cut ? maskCanvas(cut.mask) : null), [cut])
  usePreview(setPreview, () => (picture && list.length ? drawEffects(toCanvas(picture), person, list) : null), [picture, person, list])
  const looks = useMemo(() => (small && cut !== undefined ? EFFECT_LOOKS.map((look) => drawEffects(toCanvas(small), person, look.effects)) : []), [small, person, cut])
  const change = (id: EffectId, next: Partial<Effect>) => { setChosen(undefined); setList(list.map((effect) => (effect.id === id ? { ...effect, ...next } : effect))) }
  const apply = () => {
    const look = EFFECT_LOOKS.find(({ id }) => id === chosen)
    void runEdit(photo, [t('特效'), look ? t(look.label) : list.slice(0, 3).map(({ id }) => t(EFFECTS[id].label)).join(', ')].join(' · '), async (full) => {
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace')
      return { kind: 'effects', blob: await toPhoto(fromCanvas(drawEffects(toCanvas(await pixels(full)), person, list))) }
    })
    setList([]); setChosen(undefined)
  }
  return (
    <Panel title={t('特效')} hint={t('立即显示，不使用模型。粒子落在人物前后，雾气只在人物身后。')} action={<Apply label={t('应用特效')} reason={list.length ? undefined : t('请选择一种特效。')} onClick={apply} />}>
      {tabs}
      <div className="grid grid-cols-3 gap-2">{EFFECT_LOOKS.map((look, i) => <DrawnTile key={look.id} picture={looks[i] ?? small} name={t(look.label)} picked={chosen === look.id} onPick={() => { setChosen(look.id); setList(look.effects) }} />)}</div>
      {list.length > 0 && (
        <div className="space-y-2">
          {list.map((effect) => {
            const { label, sized, random, color } = EFFECTS[effect.id], name = t(label)
            return (
              <div key={effect.id} className="rounded-xl bg-background px-3 py-2">
                <div className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                  {random && <Button size="icon" variant="ghost" className="size-9" aria-label={t('重新分布：{name}', { name })} title={t('重新分布')} onClick={() => change(effect.id, { seed: effect.seed + 1 })}><DicesIcon /></Button>}
                  <Button size="icon" variant="ghost" className="size-9" aria-label={t('移除：{name}', { name })} title={t('移除')} onClick={() => { setChosen(undefined); setList(list.filter(({ id }) => id !== effect.id)) }}><XIcon /></Button>
                </div>
                <Percent label={t('强度')} value={effect.amount} onChange={(amount) => change(effect.id, { amount })} />
                {sized && <Percent label={t('大小')} value={effect.size} onChange={(size) => change(effect.id, { size })} />}
                {color && <Color label={t('颜色')} value={effect.color} onChange={(next) => change(effect.id, { color: next })} />}
              </div>
            )
          })}
        </div>
      )}
      <div>
        <Heading>{t('添加特效')}</Heading>
        <div className="flex flex-wrap gap-1.5">
          {IDS.filter((id) => !list.some((effect) => effect.id === id) && (cut || !NEEDS_PERSON.includes(id))).map((id) => <Button key={id} size="sm" variant="outline" className="min-h-9 rounded-full" onClick={() => { setChosen(undefined); setList([...list, newEffect(id)]) }}><PlusIcon />{t(EFFECTS[id].label)}</Button>)}
        </div>
      </div>
    </Panel>
  )
}

function DrawnEffects({ config, photo, cut, ready, tabs }: ToolProps & { tabs: React.ReactNode }) {
  const [idea, setIdea] = useState('')
  const [words, setWords] = useState('')
  const [keep, setKeep] = useState(true)
  const picked = MAGIC_IDEAS.find(({ label }) => label === idea)
  const text = [picked?.words, words.trim()].filter(Boolean).join(', ')
  const apply = () => void runEdit(photo, [picked && t(picked.label), words.trim().slice(0, 40)].filter(Boolean).join(' · '), async (url, from) => {
    const { addMagic } = await import('@/services/editPhoto')
    const person = keep ? await personOf(config, from) : null
    return { kind: 'effects', blob: await addMagic(config, url, text, person, picked?.front), rebuilt: true, moved: !person }
  })
  return (
    <Panel title={t('特效')} hint={t('模型在人物周围绘制特效与它发出的光，人物来自原照片。')} action={<Apply label={t('绘制特效')} ai reason={!ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : text ? undefined : t('请选择或描述一种特效。')} onClick={apply} />}>
      {tabs}
      <Chips label={t('特效')} options={MAGIC_IDEAS.map(({ label }) => ({ id: label, label }))} value={[idea]} onPick={(id) => setIdea(idea === id ? '' : id)} />
      <Field label={picked ? t('自己补充（可留空）') : t('描述特效')} htmlFor="magic-words"><Textarea id="magic-words" rows={2} className="bg-background" value={words} placeholder={t('例如：蓝色的魔法烟雾从手中升起')} onChange={(event) => setWords(event.target.value)} /></Field>
      {cut && <label className="flex min-h-9 items-center justify-between gap-3 text-sm">{t('人物保持原样')}<Switch checked={keep} onCheckedChange={setKeep} /></label>}
      <LoraFold />
    </Panel>
  )
}
