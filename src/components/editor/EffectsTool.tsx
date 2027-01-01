import { DicesIcon, PlusIcon, SparklesIcon, WandSparklesIcon, XIcon } from 'lucide-react'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Field } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { DOSE, DOSES, type Depth, MAGIC_GROUPS, MAGIC_IDEAS, type Slant } from '@/lib/editPrompts'
import { softBorder } from '@/lib/editPicture'
import { drawEffects, drawEffectsIn, type Effect, EFFECT_LOOKS, type EffectId, EFFECTS, newEffect } from '@/lib/effects'
import { fromCanvas, maskCanvas, toCanvas } from '@/lib/pictureCanvas'
import type { Pixels } from '@/lib/roomCamera'
import type { Mask } from '@/lib/swapPicture'
import { outlineOf, personOf, runEdit } from '@/store/editorStore'
import { spaceService } from '@/store/spaceWork'
import { LoraFold } from './LoraFold'
import { Apply, BrushBar, Chips, Color, DrawnTile, Heading, Panel, Percent, Tabs } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

const WAYS = [{ id: 'now', label: '即时特效', icon: WandSparklesIcon }, { id: 'drawn', label: 'AI 绘制', icon: SparklesIcon }] as const
const IDS = Object.keys(EFFECTS) as EffectId[]
/** These have nothing to work on without a person. */
const NEEDS_PERSON: EffectId[] = ['aura', 'blur', 'dim']

const DEPTHS: readonly { id: Depth; label: string }[] = [{ id: 'around', label: '人物前后' }, { id: 'behind', label: '只在人物身后' }]

const SKIES = [{ id: 'outdoors', label: '户外' }, { id: 'window', label: '窗外' }] as const
const SLANTS: readonly { id: Slant; label: string }[] = [{ id: 'mixed', label: '混合' }, { id: 'level', label: '从左到右' }, { id: 'diagonal', label: '斜向' }]

type Where = 'all' | 'in' | 'out'
const WHERE: readonly { id: Where; label: string }[] = [{ id: 'all', label: '整张照片' }, { id: 'in', label: '我涂抹的地方' }, { id: 'out', label: '涂抹以外' }]

/** Where the effect goes, with the brush when it is not everywhere. */
function useWhere({ pad, brush, setBrush, cut, setMode }: ToolProps, options: readonly Where[]) {
  const [where, setWhere] = useState<Where>('all')
  const strokes = useSyncExternalStore(pad.subscribe, pad.snapshot)
  useEffect(() => { if (where === 'all') return; setMode('brush'); return () => setMode('move') }, [where, setMode])
  const view = (
    <div className="space-y-3">
      <Tabs label={t('用在哪里')} options={WHERE.filter(({ id }) => options.includes(id))} value={where} onPick={setWhere} />
      {where !== 'all' && <BrushBar pad={pad} brush={brush} setBrush={setBrush} cut={cut} />}
    </div>
  )
  return { where, strokes, view, unpainted: where !== 'all' && pad.empty }
}

export function EffectsTool(props: ToolProps) {
  const [way, setWay] = useState<(typeof WAYS)[number]['id']>('now')
  const tabs = <Tabs label={t('特效')} options={WAYS} value={way} onPick={setWay} />
  return way === 'now' ? <InstantEffects {...props} tabs={tabs} /> : <DrawnEffects {...props} tabs={tabs} />
}

function InstantEffects({ tabs, ...props }: ToolProps & { tabs: React.ReactNode }) {
  const { config, photo, photos, url, cut, ready, pad, setPreview } = props
  const { where, strokes, view, unpainted } = useWhere(props, ['all', 'in', 'out'])
  const [list, setList] = useState<Effect[]>([])
  const [chosen, setChosen] = useState<string>()
  const picture = usePixels(url, PREVIEW), small = usePixels(url, 200)
  const person = useMemo(() => (cut ? maskCanvas(cut.mask) : null), [cut])
  const areaOf = () => { const painted = where === 'all' ? null : pad.read(); return painted && softBorder(painted) }
  const draw = (source: Pixels, body: HTMLCanvasElement | null, area: Mask | null) => (area ? drawEffectsIn(toCanvas(source), body, list, maskCanvas(area), where === 'out') : drawEffects(toCanvas(source), body, list))
  usePreview(setPreview, () => (picture && list.length && !unpainted ? draw(picture, person, areaOf()) : null), [picture, person, list, where, strokes])
  const looks = useMemo(() => (small && cut !== undefined ? EFFECT_LOOKS.map((look) => drawEffects(toCanvas(small), person, look.effects)) : []), [small, person, cut])
  const change = (id: EffectId, next: Partial<Effect>) => { setChosen(undefined); setList(list.map((effect) => (effect.id === id ? { ...effect, ...next } : effect))) }
  const apply = (all: boolean) => {
    const area = areaOf(), look = EFFECT_LOOKS.find(({ id }) => id === chosen)
    for (const item of all ? photos : [photo]) void runEdit(item, [t('特效'), look ? t(look.label) : list.slice(0, 3).map(({ id }) => t(EFFECTS[id].label)).join(', ')].join(' · '), async (full, from) => {
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace')
      const other = item === photo ? null : await outlineOf(config, from, ready)
      return { kind: 'effects', blob: await toPhoto(fromCanvas(draw(await pixels(full), item === photo ? person : other && maskCanvas(other), area))) }
    })
    setList([]); setChosen(undefined); pad.finish()
  }
  return (
    <Panel title={t('特效')} hint={t('立即显示，不使用模型。粒子落在人物前后，雾气只在人物身后。')} action={<Apply label={t('应用特效')} reason={!list.length ? t('请选择一种特效。') : unpainted ? t('请先在照片上涂抹。') : undefined} all={where === 'all' ? { count: photos.length, onClick: () => apply(true) } : undefined} onClick={() => apply(false)} />}>
      {tabs}
      <div className="grid grid-cols-3 gap-2">{EFFECT_LOOKS.map((look, i) => <DrawnTile key={look.id} picture={looks[i] ?? small} name={t(look.label)} picked={chosen === look.id} onPick={() => { setChosen(look.id); setList(look.effects) }} />)}</div>
      {view}
      {list.length > 0 && (
        <div className="space-y-4">
          {list.map((effect) => {
            const { label, sized, random, color } = EFFECTS[effect.id], name = t(label)
            return (
              <div key={effect.id} className="space-y-1.5">
                <div className="flex items-center gap-0.5">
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

function DrawnEffects({ tabs, ...props }: ToolProps & { tabs: React.ReactNode }) {
  const { config, photo, photos, cut, ready, pad } = props
  const { where, view, unpainted } = useWhere(props, ['all', 'in'])
  const [idea, setIdea] = useState('')
  const [words, setWords] = useState('')
  const [keep, setKeep] = useState(true)
  const [depth, setDepth] = useState<Depth>('around')
  const [seen, setSeen] = useState<(typeof SKIES)[number]['id']>('outdoors')
  const [slant, setSlant] = useState<Slant>('mixed')
  const [dose, setDose] = useState(DOSE)
  const picked = MAGIC_IDEAS.find(({ label }) => label === idea)
  const soft = Boolean(picked?.soft), behind = soft ? (picked?.fixed ?? depth) === 'behind' : keep
  const say = (alone: boolean) => [alone ? picked?.here : picked?.soft?.({ ...dose, indoors: seen === 'window', slant }, behind) ?? picked?.words, words.trim()].filter(Boolean).join(', ')
  const text = say(false)
  const apply = (all: boolean) => {
    const area = where === 'in' ? pad.read() : null
    for (const item of all ? photos : [photo]) void runEdit(item, [picked && t(picked.label), words.trim().slice(0, 40)].filter(Boolean).join(' · '), async (url, from) => {
      const { addMagic, placeMagic } = await import('@/services/editPhoto')
      const person = behind ? await personOf(config, from) : null
      // Smoke at the feet lies in front of the person, also where it was painted.
      if (area) return { kind: 'effects', blob: await placeMagic(config, url, say(true), area, picked?.front ? null : person), rebuilt: true }
      return { kind: 'effects', blob: await addMagic(config, url, text, person, { front: picked?.front, soft: soft ? picked?.kind ?? 'add' : undefined, veil: picked?.veil?.[dose.amount - 1] }), rebuilt: true, moved: !person }
    })
    pad.finish()
  }
  // Right below the chosen chip: the list is longer than the panel.
  const settings = soft && (where === 'all' || !picked?.fixed) && (
    <div className="mt-3 space-y-3">
      {!picked?.fixed && <Tabs label={t('位置')} options={DEPTHS} value={depth} onPick={setDepth} />}
      {picked?.sky && where === 'all' && <Tabs label={t('天空在哪里')} options={SKIES} value={seen} onPick={setSeen} />}
      {picked?.slanted && where === 'all' && <Tabs label={t('方向')} options={SLANTS} value={slant} onPick={setSlant} />}
      {where === 'all' && (
        <div className="space-y-1.5">
          {([['amount', '数量'], ['size', '大小']] as const).filter(([key]) => key === 'amount' || picked?.sized !== false).map(([key, label]) => <Percent key={key} label={t(label)} value={dose[key]} min={1} max={DOSES} unit={` / ${DOSES}`} reset={DOSE[key]} onChange={(value) => setDose({ ...dose, [key]: value })} />)}
        </div>
      )}
    </div>
  )
  return (
    <Panel title={t('特效')} hint={t('模型绘制特效与它的光。轻柔的特效可在人物前面，也可只在身后；每次加一种，可以叠加。')} action={<Apply label={t('绘制特效')} ai reason={!ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : !text ? t('请选择或描述一种特效。') : unpainted ? t('请先在照片上涂抹。') : undefined} all={where === 'all' ? { count: photos.length, onClick: () => apply(true) } : undefined} onClick={() => apply(false)} />}>
      {tabs}
      {MAGIC_GROUPS.map(({ label, ideas, note }) => (
        <div key={label}>
          <Heading>{t(label)}</Heading>
          <Chips label={t(label)} options={ideas.map(({ label: name }) => ({ id: name, label: name }))} value={[idea]} onPick={(id) => setIdea(idea === id ? '' : id)} />
          {note && picked && ideas.includes(picked) && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{t(note)}</p>}
          {picked && ideas.includes(picked) && settings}
        </div>
      ))}
      <Field label={picked ? t('自己补充（可留空）') : t('描述特效')} htmlFor="magic-words"><Textarea id="magic-words" rows={2} className="bg-background" value={words} placeholder={t('例如：蓝色的魔法烟雾从手中升起')} onChange={(event) => setWords(event.target.value)} /></Field>
      {view}
      {where === 'in' && <p className="text-xs leading-relaxed text-muted-foreground">{t('按特效应有的形状涂抹：模型会把涂抹的形状画成特效。')}</p>}
      {cut && !soft && <label className="flex min-h-9 items-center justify-between gap-3 text-sm">{t('人物保持原样')}<Switch checked={keep} onCheckedChange={setKeep} /></label>}
      <LoraFold />
    </Panel>
  )
}
