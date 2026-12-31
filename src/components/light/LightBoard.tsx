import { Link } from '@tanstack/react-router'
import { BoxIcon, CameraIcon, CheckIcon, CopyIcon, DownloadIcon, LayoutGridIcon, LoaderCircleIcon, ScanTextIcon, SlidersHorizontalIcon, Trash2Icon, WandSparklesIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { MAIN_BUTTON, SIDE_BUTTON, StageStart, type StageTool, ToolStage } from '@/components/common/ToolStage'
import { PickTile } from '@/components/common/PickTile'
import { useShownTool } from '@/components/common/useShownTool'
import { Tabs } from '@/components/editor/parts'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { readPhotos } from '@/components/extractor/readPhotos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import type { PlanRow } from '@/lib/lightPlan'
import { lightPresets, ownPhoto } from '@/lib/lightPresets'
import { DAYLIGHT, DEFAULT_LIGHT, type Gear, lightGuide, lightPattern, type LightReading, type LightSetup, mainSide, patternText, sourceText } from '@/lib/lightSetup'
import { activeSet, groupLight } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { lightKey, patchLightSetup, readLightOf, updateLightSetups } from '@/store/lightStore'
import { setGroupLight, usePhotoshoot } from '@/store/photoshootStore'
import { useSpaceWork } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'
import { LightAdjust } from './LightAdjust'
import { LightModel } from './LightModel'
import { LightPlan } from './LightPlan'
import { LightSample } from './LightSample'
import { LightStage } from './LightStage'
import { ownEffect } from './lightOptions'
import { FixPanel, FixPicture } from './PhotoFix'
import { PicturePicker } from './PicturePicker'
import { usePhotoFix } from './usePhotoFix'

type Tool = 'lights' | 'build' | 'adjust' | 'fix'
/** What was open stays open while the user goes to the photoshoot and comes back. */
const last: { tool: Tool; id: string } = { tool: 'lights', id: 'preset-window' }
const remember = (next: Partial<typeof last>) => { Object.assign(last, next) }

interface Entry { setup: LightSetup; name: string; effect: string; photo?: string; own: boolean }

/** Where a photo or its settings are still missing. */
const Waiting = ({ busy, text, children }: { busy: boolean; text: string; children?: ReactNode }) => (
  <div className="flex min-h-[48dvh] flex-1 flex-col items-center justify-center gap-4 rounded-2xl bg-background px-6 text-center text-muted-foreground">
    {busy ? <p role="status" className="flex items-center gap-2"><LoaderCircleIcon className="size-5 animate-spin text-primary motion-reduce:animate-none" />{t('正在解析光线…')}</p> : <><p className="max-w-[48ch] text-pretty">{text}</p>{children}</>}
  </div>
)

/** Lights as a stage: all of them side by side, the set in 3D, the settings of one, and an own photo brought close to it. */
export function LightBoard({ config, setups, canRead }: { config: ApiConfig; setups: LightSetup[]; canRead: boolean }) {
  const [tool, setTool] = useState<Tool>(last.tool)
  const [id, setId] = useState(last.id)
  const [gearOf, setGear] = useState<Gear>()
  const [role, setRole] = useState<PlanRow['id']>('main')
  const work = useSpaceWork()
  const group = activeSet(usePhotoshoot().state)

  const ready: Entry[] = lightPresets().map((preset) => ({ setup: preset, name: preset.name, effect: preset.effect, own: false }))
  const mine: Entry[] = setups.map((setup) => ({ setup, name: setup.name || t('布光'), effect: setup.reading ? ownEffect(setup.reading) : t('还没有解析。'), photo: ownPhoto(setup), own: true }))
  const all = [...mine, ...ready]
  const entry = all.find(({ setup }) => setup.id === id) ?? ready[0]
  const { setup } = entry, light = setup.reading
  const gear = gearOf ?? (light && !DAYLIGHT.includes(light.source) ? 'lamp' : 'window')
  const reading = Boolean(work[lightKey(setup.id, 'goal')]), readingMine = Boolean(work[lightKey(setup.id, 'mine')])
  const inBurst = group?.light?.id === setup.id
  const fix = usePhotoFix(tool === 'fix' ? setup : undefined)
  const strip = useShownTool(setup.id), lights = useRef<HTMLDivElement>(null)
  // Only the sheet moves, never the page.
  useEffect(() => {
    const sheet = lights.current, tile = sheet?.querySelector('[aria-pressed="true"]')
    if (!sheet || !tile) return
    const box = sheet.getBoundingClientRect(), at = tile.getBoundingClientRect()
    if (at.top < box.top) sheet.scrollTop -= box.top - at.top + 8
    else if (at.bottom > box.bottom) sheet.scrollTop += at.bottom - box.bottom + 8
  }, [setup.id])

  const open = (next: Tool) => { remember({ tool: next }); setTool(next) }
  const pick = (next: string) => { remember({ id: next }); setId(next); setGear(undefined); setRole('main') }
  const add = async ({ name, url }: { name: string; url: string }) => {
    const id = crypto.randomUUID()
    await updateLightSetups((list) => [{ id, name, url }, ...list])
    pick(id)
    void readLightOf(config, id, 'goal', url)
  }
  /** Ready-made lights stay as they are; what is changed is a copy. */
  const copy = async (change?: Partial<LightSetup>) => {
    const own: LightSetup = { id: crypto.randomUUID(), name: entry.name, url: setup.url, reading: light, ...change }
    await updateLightSetups((list) => [own, ...list])
    pick(own.id)
    return own.id
  }
  const patch = (change: Partial<LightSetup>) => void patchLightSetup(setup.id, (item) => ({ ...item, ...change }))
  const adjust = (next: Partial<LightReading>) => light && patch({ reading: { ...light, ...next } })
  const addMine = async (url: string) => {
    const change = { mine: { url, strength: 80 } }
    if (!entry.own) { const id = await copy(change); void readLightOf(config, id, 'mine', url); return }
    await patchLightSetup(setup.id, (item) => ({ ...item, ...change }))
    void readLightOf(config, setup.id, 'mine', url)
  }
  const remove = () => {
    if (!window.confirm(t('删除布光「{name}」？此操作无法撤销。', { name: entry.name }))) return
    void updateLightSetups((list) => list.filter((item) => item.id !== setup.id))
    pick(all[all.indexOf(entry) + 1]?.setup.id ?? ready[0].setup.id)
  }
  const step = (key: string) => {
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return false
    pick(all[(all.indexOf(entry) + (key === 'ArrowRight' ? 1 : -1) + all.length) % all.length].setup.id)
    return true
  }

  const tools: StageTool<Tool>[] = [
    { id: 'lights', icon: LayoutGridIcon, label: t('全部布光'), note: t('并排比较，选一种光') },
    { id: 'build', icon: BoxIcon, label: t('怎样布置'), note: t('立体查看灯、反光板与相机') },
    { id: 'adjust', icon: SlidersHorizontalIcon, label: t('调整光'), note: t('改变方向、软硬与明暗') },
    { id: 'fix', icon: WandSparklesIcon, label: t('修正照片'), note: t('让自己的照片接近这种光') },
  ]
  const pattern = light && patternText(lightPattern(light))
  const fillIn = <Button variant="ghost" className="min-h-10 bg-background" onClick={() => { patch({ reading: DEFAULT_LIGHT }); open('adjust') }}><SlidersHorizontalIcon />{t('自己填写')}</Button>
  const missing = <Waiting busy={reading} text={canRead ? t('还没有解析。') : t('自动解析需要 ComfyUI 与 Qwen3-VL 模型，见 docs/comfyui-local.md。也可以自己填写。')}>{canRead && <Button className="min-h-10" onClick={() => void readLightOf(config, setup.id, 'goal', setup.url)}><ScanTextIcon />{t('解析光线')}</Button>}{fillIn}</Waiting>

  const sheet = (title: string, list: Entry[]) => (
    <section aria-label={title}>
      <h2 className="mb-2.5 px-1 text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="grid gap-x-2.5 gap-y-5 [grid-template-columns:repeat(auto-fill,minmax(min(17rem,100%),1fr))]">
        {list.map((item) => (
          <PickTile key={item.setup.id} label={t('选用布光：{name}', { name: item.name })} name={item.name} note={item.effect} picked={item === entry} onPick={() => pick(item.setup.id)} onDoubleClick={() => { pick(item.setup.id); open('build') }} aspect="aspect-3/2">
            <LightSample wide light={item.setup.reading} photo={item.photo} />
            {work[lightKey(item.setup.id, 'goal')] && <span className="absolute inset-0 flex items-center justify-center bg-black/50"><LoaderCircleIcon className="size-6 animate-spin text-primary motion-reduce:animate-none" /></span>}
          </PickTile>
        ))}
      </div>
    </section>
  )

  const intro = (
    <div>
      <h2 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{tool === 'lights' || !pattern ? entry.name : tool === 'fix' ? t('修正我的照片') : tool === 'adjust' ? t('调整光') : entry.name}</h2>
      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">
        {tool === 'fix' ? t('加入自己的照片，按这种效果计算修正，并说明哪些需要重拍。修正在浏览器中完成，不会改变人物。') : tool === 'adjust' ? t('人像、灰球与俯视图会立即跟着改变。') : pattern ? pattern.why : t('人脸清晰可见时方向最准确。照片会发送给你的 ComfyUI 解析，结果只保存在浏览器中。')}
      </p>
    </div>
  )
  const facts = light && <p className="text-sm">{[...(entry.own ? [pattern!.name] : []), sourceText(light.source), light.hard ? t('硬光') : t('柔光'), ...(light.mixed ? [t('冷暖混合')] : [])].join(t('、'))}</p>
  const manage = entry.own && (
    <div className="grid gap-3 border-t border-border pt-5">
      <label className="grid gap-2 text-sm font-medium">{t('布光名称')}<Input value={setup.name} maxLength={80} className="h-10 bg-background" onChange={(event) => patch({ name: event.target.value })} /></label>
      <div className="flex flex-wrap gap-1.5">
        {canRead && entry.photo && <Button size="sm" variant="ghost" className="min-h-9 bg-background" disabled={reading} onClick={() => void readLightOf(config, setup.id, 'goal', setup.url)}>{reading ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <ScanTextIcon />}{reading ? t('正在解析光线…') : light ? t('重新解析') : t('解析光线')}</Button>}
        <Button size="sm" variant="ghost" className="min-h-9 bg-background" onClick={remove}><Trash2Icon />{t('删除')}</Button>
      </div>
    </div>
  )
  const panel = (
    <div className="grid min-w-0 gap-5">
      {intro}
      {tool === 'lights' && (
        <>
          <LightSample light={light} photo={entry.photo} className="rounded-xl" wide />
          {facts}
          {light && !light.measured && entry.photo && <p className="text-xs text-muted-foreground">{t('脸部不清楚或看不到，光的方向为估计值。请对照照片检查。')}</p>}
          <Button variant="ghost" className={SIDE_BUTTON} disabled={!light} onClick={() => open('build')}><BoxIcon />{t('立体查看怎样布置')}</Button>
          {manage || (
            <div className="grid gap-2 border-t border-border pt-5">
              <h3 className="text-sm font-medium">{t('从照片读取布光')}</h3>
              <PhotoDrop label={t('点击或拖入喜欢的照片，可多选')} fallbackName={t('布光')} onAdd={add} />
              <PicturePicker dark onPick={(picture) => void add(picture)} />
            </div>
          )}
        </>
      )}
      {tool === 'build' && light && (
        <>
          <Tabs label={t('手边有什么')} options={[{ id: 'window', label: '窗户' }, { id: 'lamp', label: '灯或闪光灯' }] as const} value={gear} onPick={setGear} />
          <LightPlan light={light} picked={role} onPick={setRole} />
          <div>
            <h4 className="text-sm font-semibold">{t('按顺序布置')}</h4>
            <ol className="mt-3 grid gap-4">
              {lightGuide(light, gear).map(({ title, text }, i) => (
                <li key={title} className="flex min-w-0 gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/18 text-xs font-semibold text-primary tabular-nums">{i + 1}</span>
                  <div className="min-w-0"><p className="text-sm font-medium">{title}</p>{text.map((line) => <p key={line} className="mt-1 text-[0.8125rem] leading-relaxed text-muted-foreground">{line}</p>)}</div>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
      {tool === 'adjust' && light && (entry.own ? <><LightAdjust light={light} onChange={adjust} />{manage}</> : (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t('现成布光保持不变。复制一份后即可调整。')}</p>
          <Button variant="ghost" className={SIDE_BUTTON} onClick={() => void copy()}><CopyIcon />{t('复制并调整')}</Button>
        </div>
      ))}
      {tool === 'fix' && (entry.own && setup.mine ? <FixPanel key={setup.id} setup={setup} mine={setup.mine} fix={fix} reading={readingMine} /> : (
        <div className="grid gap-2">
          <PhotoDrop large label={t('点击或拖入自己的照片')} fallbackName={t('照片')} onAdd={({ url }) => addMine(url)} />
          <PicturePicker dark onPick={({ url }) => void addMine(url)} />
        </div>
      ))}
    </div>
  )

  const fixing = tool === 'fix' && entry.own && setup.mine
  const use = (
    <Button data-apply={fixing ? undefined : true} variant={fixing || inBurst ? 'ghost' : 'default'} aria-pressed={inBurst} disabled={!light} title={inBurst ? t('点击取消使用') : t('当前选组的每一张都按这种光拍摄')} className={fixing || inBurst ? SIDE_BUTTON : MAIN_BUTTON} onClick={() => void setGroupLight(inBurst ? undefined : groupLight({ ...setup, name: entry.name }))}>
      {inBurst ? <CheckIcon className="text-primary" /> : <CameraIcon />}{inBurst ? t('已用于「{name}」', { name: group?.name ?? '' }) : t('用于连拍')}
    </Button>
  )
  const action = (
    <>
      {fixing && <Button data-apply className={MAIN_BUTTON} disabled={!fix.shown || fix.saving} onClick={fix.save}>{fix.saving ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <DownloadIcon />}{t('下载修正后的照片')}</Button>}
      {use}
      {inBurst && !fixing && <Button className={MAIN_BUTTON} asChild><Link to="/photoshoot"><CameraIcon />{t('前往写真连拍')}</Link></Button>}
    </>
  )

  const side = light ? mainSide(light) : 0
  return (
    <ToolStage
      label={t('布光解析')} tools={tools} tool={tool} onTool={open} panel={panel} panelKey={`${tool}|${setup.id}`} action={action} onKey={step}
      onFiles={(files) => void readPhotos(files, tool === 'fix' ? { fallbackName: t('照片'), large: true, onAdd: ({ url }) => addMine(url) } : { fallbackName: t('布光'), onAdd: add })}
      // The page is lit from where the chosen light stands.
      glow={<div className="h-full transition-[background] duration-500 motion-reduce:transition-none" style={{ background: `radial-gradient(ellipse 62% 70% at ${50 + 50 * Math.sin((side * Math.PI) / 180)}% ${light && Math.abs(side) > 100 ? 25 : 0}%, ${light && DAYLIGHT.includes(light.source) ? 'rgb(150 190 255 / 0.2)' : 'rgb(255 194 102 / 0.22)'}, transparent 72%)` }} />}
      top={(
        <div ref={strip as React.RefObject<HTMLDivElement | null>} role="group" aria-label={t('布光')} className="scroll-quiet flex min-w-0 items-center gap-1.5 overflow-x-auto p-1 [&_button.border-dashed]:size-12">
          <PhotoDrop small label={t('点击或拖入喜欢的照片，可多选')} fallbackName={t('布光')} onAdd={add} />
          {all.map((item) => (
            <button key={item.setup.id} type="button" aria-pressed={item === entry} onClick={() => pick(item.setup.id)} className={cn('flex h-12 max-w-52 shrink-0 items-center gap-2.5 rounded-xl pr-3.5 pl-1.5 text-left transition outline-none focus-visible:ring-3 focus-visible:ring-ring', item === entry ? 'bg-white/16' : 'bg-background text-muted-foreground hover:text-foreground')}>
              {item.photo ? <img src={item.photo} alt="" className="size-9 shrink-0 rounded-lg object-cover object-top" /> : item.setup.reading && <LightModel light={item.setup.reading} className="size-9 shrink-0 rounded-lg" />}
              <span className="truncate text-sm font-medium">{item.name}</span>
            </button>
          ))}
        </div>
      )}
    >
      {tool === 'lights' && <div ref={lights} className="scroll-quiet grid min-h-0 flex-1 content-start gap-7 p-1 @3xl:overflow-y-auto">{mine.length > 0 && sheet(t('来自我的照片'), mine)}{sheet(t('现成布光'), ready)}</div>}
      {tool === 'build' && (light ? <LightStage key={`${setup.id}|${gear}`} tall light={light} gear={gear} role={role} onRole={setRole} /> : missing)}
      {tool === 'adjust' && (light ? (
        <div className={cn('grid min-h-0 flex-1 gap-2.5', entry.photo && '@4xl:grid-cols-2')}>
          {entry.photo && <img src={entry.photo} alt={entry.name} className="h-[42dvh] w-full rounded-2xl bg-background object-contain @3xl:h-full @3xl:min-h-0" />}
          <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-2xl bg-[#17181c]"><LightSample wide light={light} className="w-full max-w-[min(100%,calc((100dvh-9rem)*1.5))]" /></div>
        </div>
      ) : missing)}
      {tool === 'fix' && (fixing ? <FixPicture key={setup.id} fix={fix} /> : (
        <StageStart title={t('把这种光带到自己的照片上')} text={t('按「{name}」的明暗与颜色计算修正，并告诉你哪些只有重拍才能改变。', { name: entry.name })}>
          <PhotoDrop button large label={t('选择照片')} fallbackName={t('照片')} onAdd={({ url }) => addMine(url)} />
        </StageStart>
      ))}
    </ToolStage>
  )
}
