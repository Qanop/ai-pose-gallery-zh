import '@/components/common/stage.css'
import { BotIcon, IdCardIcon, ImageIcon, type LucideIcon, Maximize2Icon, Minimize2Icon, PersonStandingIcon, PlusIcon, ShirtIcon, SunMediumIcon, TextIcon, UserRoundIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { isNsfwPose } from '@/api/gallery'
import { InPanel } from '@/components/common/inPanel'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { useShownTool } from '@/components/common/useShownTool'
import { isTyping } from '@/components/editor/keys'
import { LightModel } from '@/components/light/LightModel'
import { lightOptions } from '@/components/light/lightOptions'
import { ModelSettings } from '@/components/studio/ModelSettings'
import { Button } from '@/components/ui/button'
import { characterName, costumeName, portraitStyle, t } from '@/i18n'
import type { LightReading } from '@/lib/lightSetup'
import { type BurstBlocker, groupTemplate, type PoseSet, type Shot } from '@/lib/photoshoot'
import { shownPose, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { useLightSetups } from '@/store/lightStore'
import { newSet, updatePhotoshoot, useShotImage } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import { BurstBar, BurstPanel } from './BurstPanel'
import { LightPanel } from './LightPanel'
import { ModelPanel, OutfitPanel } from './ModelPanel'
import { PoseSetPanel } from './PoseSetPanel'
import { PromptPanel } from './PromptPanel'
import { ScenePanel } from './ScenePanel'
import { ShotGallery } from './ShotGallery'
import type { StartJobs } from './useStartJobs'

type Tool = 'model' | 'outfit' | 'scene' | 'light' | 'poses' | 'engine' | 'prompt'
interface Entry { id: Tool; icon: LucideIcon; label: string; /** What is chosen. */ value: string; image?: string; /** Drawn instead of an image. */ light?: LightReading; missing?: boolean }

interface Props {
  sets: PoseSet[]
  set: PoseSet | null
  shots: Shot[]
  blockers: BurstBlocker[]
  /** Name of the image model. */
  engine: string
  canShoot: boolean
  checking: boolean
  start: StartJobs
  startError: string
  onZoom: OpenZoom
  onUploadingChange: (id: string | null) => void
}

/** The tool stays open while the user picks poses in the library and comes back. */
const last: { tool: Tool } = { tool: 'model' }

function useEntries(set: PoseSet | null, visible: PoseSet['poses'], blockers: BurstBlocker[], engine: string): Entry[] {
  const { recipe } = useStudio()
  const { state: setups } = useLightSetups()
  const { character, portrait, costume } = recipe, isCard = recipe.mode === 'character'
  const light = set?.light && lightOptions(setups, set.light).find((option) => option.id === set.light?.id)
  return [
    isCard
      ? { id: 'model', icon: IdCardIcon, label: t('角色卡'), value: character ? characterName(character) : t('请选择'), image: character?.缩略图, missing: !character }
      : { id: 'model', icon: UserRoundIcon, label: t('模特'), value: portrait ? portraitStyle(portrait) : t('请选择'), image: portrait?.缩略图, missing: !portrait },
    { id: 'outfit', icon: ShirtIcon, label: t('服装'), value: isCard ? t('由角色卡决定') : costume ? costumeName(costume) : t('沿用人像中的服装'), image: isCard ? undefined : costume?.缩略图 },
    ...(set ? [
      { id: 'scene' as const, icon: ImageIcon, label: t('拍摄场景'), value: set.sceneImage?.name || set.scene || t('默认棚拍背景'), image: set.sceneImage?.url },
      { id: 'light' as const, icon: SunMediumIcon, label: t('布光'), value: light ? light.name : t('由场景与画风决定'), image: light ? light.url : undefined, light: light ? light.reading : undefined },
      { id: 'poses' as const, icon: PersonStandingIcon, label: t('姿势选组'), value: visible.length ? t('{n} 个姿势', { n: visible.length }) : t('请选择'), image: visible[0] && shownPose(visible[0]), missing: !visible.length },
    ] : []),
    { id: 'engine', icon: BotIcon, label: t('AI 模型'), value: engine, missing: blockers.some((item) => item.kind !== 'reference') },
    { id: 'prompt', icon: TextIcon, label: t('提示词'), value: t('连拍提示词') },
  ]
}

/** The photoshoot as a stage: the set-up on the left, the shots in the middle, the settings of the open tool on the right. */
export function Shoot({ sets, set, shots, blockers, engine, canShoot, checking, start, startError, onZoom, onUploadingChange }: Props) {
  const { recipe, apiConfig, safeMode } = useStudio()
  const [chosen, setChosen] = useState<Tool>(last.tool)
  const [large, setLarge] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [viewingId, setViewingId] = useState('')
  const [follow, setFollow] = useState(0)
  const [focus, setFocus] = useState<string | null>(null)
  const gallery = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const entries = useEntries(set, poses, blockers, engine)
  const tool = entries.some(({ id }) => id === chosen) ? chosen : 'model'
  const rail = useShownTool(tool)
  const poseId = poses.some((pose) => pose.id === focus) ? focus : null
  const newest = shots.reduce<Shot | undefined>((best, shot) => (!best || shot.createdAt > best.createdAt ? shot : best), undefined)
  const { url: photo } = useShotImage(viewingId || newest?.id || '')
  const glow = (newest && photo) || entries.find(({ image }) => image)?.image

  const open = (id: Tool) => { last.tool = id; setChosen(id); if (id !== 'poses') setFocus(null); panel.current?.scrollTo({ top: 0 }) }
  const showPose = (id: string | null) => { setFocus(id); setViewingId(''); if (id) { last.tool = 'poses'; setChosen('poses') } panel.current?.scrollTo({ top: 0 }) }
  const shoot: StartJobs = async (kind, build) => {
    await start(kind, build)
    if (kind !== 'shot') return
    setViewingId('')
    setFollow((count) => count + 1)
  }
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (isTyping(event.target) || event.altKey || document.querySelector('[role=dialog]')) return
    if (event.metaKey || event.ctrlKey) {
      if (event.key === 'Enter') { event.preventDefault(); document.querySelector<HTMLButtonElement>('.photo-stage [data-apply]')?.click() }
      return
    }
    const entry = entries[Number(event.key) - 1]
    if (entry) open(entry.id)
    else if (event.key.toLowerCase() === 'f') setLarge(!large)
    else if (event.key === 'Escape' && !viewingId) { if (poseId) showPose(null); else setLarge(false) }
  })
  useEffect(() => { const listen = (event: KeyboardEvent) => key(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen) }, [])
  useEffect(() => { if (!large) return; const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = old } }, [large])

  const burst = { set, shots, blockers, start: shoot, checking }
  return (
    <section aria-label={t('写真连拍')} className={cn('photo-stage dark @container isolate min-w-0 bg-(--stage) text-foreground', large ? 'fixed inset-0 z-40 overflow-y-auto' : 'relative overflow-clip rounded-2xl')}>
      {glow && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[70dvh] overflow-hidden [mask-image:linear-gradient(black_55%,transparent)] @3xl:h-full @3xl:[mask-image:none]"><img key={glow} src={referenceImageUrl(glow)} alt="" className="stage-glow" /></div>}
      <div className={cn('flex min-w-0 flex-col gap-2.5 p-2.5', large ? 'min-h-full @3xl:h-full' : '@3xl:h-[max(35rem,calc(100dvh-5rem))]')}>
        <div className="flex min-w-0 items-center gap-2">
          <div role="group" aria-label={t('姿势选组')} className="scroll-quiet flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto p-1">
            {sets.map((item) => {
              const on = item.id === set?.id, cover = item.poses.find((pose) => !safeMode || !isNsfwPose(pose))
              return (
                <button key={item.id} type="button" aria-pressed={on} onClick={() => { showPose(null); void updatePhotoshoot((state) => ({ ...state, activeId: item.id })) }} className={cn('flex h-12 max-w-56 shrink-0 items-center gap-2.5 rounded-xl pr-3.5 pl-1.5 text-left transition outline-none focus-visible:ring-3 focus-visible:ring-ring', on ? 'bg-white/16' : 'bg-background text-muted-foreground hover:text-foreground')}>
                  <span className="size-9 shrink-0 overflow-hidden rounded-lg bg-white">{cover && <img src={referenceImageUrl(shownPose(cover))} alt="" className="h-full w-full object-cover object-top" />}</span>
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{item.name}</span><span className="block text-xs text-muted-foreground tabular-nums">{t('{n} 个姿势', { n: item.poses.length })}</span></span>
                </button>
              )
            })}
            <Button variant="ghost" size="icon" className="size-12 shrink-0 rounded-xl border border-dashed border-white/25" aria-label={t('新建选组')} title={t('新建选组')} onClick={() => { showPose(null); void newSet() }}><PlusIcon /></Button>
          </div>
          <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-pressed={large} aria-label={large ? t('退出全屏') : t('全屏')} title={`${large ? t('退出全屏') : t('全屏')} (F)`} onClick={() => setLarge(!large)}>{large ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
        </div>
        <div className="grid min-w-0 gap-2.5 @3xl:min-h-0 @3xl:flex-1 @3xl:grid-cols-[5.5rem_minmax(0,1fr)_20rem] @6xl:grid-cols-[5.5rem_minmax(0,1fr)_23rem]">
          <nav ref={rail} aria-label={t('拍摄设置')} className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto rounded-2xl bg-(--panel) p-1.5 @3xl:max-h-full @3xl:flex-col @3xl:self-start @3xl:overflow-y-auto">
            {entries.map(({ id, icon: Icon, label, value, image, light, missing }, i) => (
              <button key={id} type="button" aria-pressed={tool === id} aria-label={`${label}: ${value}`} title={`${label}: ${value} (${i + 1})`} onClick={() => open(id)}
                className={cn('relative flex w-19 shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[0.6875rem] font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset @3xl:w-auto', tool === id ? 'bg-primary/18 text-primary' : 'text-muted-foreground hover:bg-background hover:text-foreground')}>
                {image
                  ? <span className={cn('size-13 overflow-hidden rounded-lg', id === 'poses' && 'bg-white', tool === id && 'ring-2 ring-primary')}><img src={referenceImageUrl(image)} alt="" className="h-full w-full object-cover object-top" /></span>
                  : light ? <LightModel light={light} className={cn('size-13 rounded-lg', tool === id && 'ring-2 ring-primary')} />
                  : <span className={cn('flex items-center justify-center rounded-lg', id === 'engine' || id === 'prompt' ? 'h-8 w-13' : 'size-13 bg-background')}><Icon className="size-5" strokeWidth={1.75} /></span>}
                {label}
                {missing && <span className="absolute top-1 right-2.5 size-3 rounded-full bg-red-400 ring-2 ring-(--stage)"><span className="sr-only">{t('请选择')}</span></span>}
              </button>
            ))}
          </nav>
          <div ref={gallery} className="order-3 flex min-h-0 min-w-0 scroll-mt-16 flex-col @3xl:order-none">
            <ShotGallery key={set?.id} set={set} poses={poses} shots={shots} canShoot={canShoot} start={shoot} follow={follow} poseId={poseId} onPose={showPose} viewingId={viewingId} onView={setViewingId} onZoom={onZoom} />
          </div>
          <div className="order-2 flex min-h-0 min-w-0 flex-col rounded-2xl bg-(--panel) @3xl:order-none">
            <div ref={panel} className="scroll-quiet min-h-0 min-w-0 flex-1 p-4 @3xl:overflow-y-auto">
              <InPanel value>
                {tool === 'model' && <ModelPanel set={set} />}
                {tool === 'outfit' && <OutfitPanel />}
                {tool === 'scene' && set && <ScenePanel set={set} onZoom={onZoom} />}
                {tool === 'light' && set && <LightPanel set={set} />}
                {tool === 'poses' && set && <PoseSetPanel set={set} shots={shots} canShoot={canShoot} start={shoot} poseId={poseId} onPose={showPose} onZoom={onZoom} />}
                {tool === 'engine' && <ModelSettings title={t('模型与参数')} prompt={groupTemplate(recipe, apiConfig, set)} showAdvanced={advanced} onAdvancedChange={setAdvanced} onPreview={onZoom} onUploadingChange={onUploadingChange} />}
                {tool === 'prompt' && <PromptPanel set={set} />}
              </InPanel>
            </div>
            <div className="shrink-0 border-t border-border p-3"><BurstPanel {...burst} startError={startError} /></div>
          </div>
        </div>
      </div>
      <BurstBar {...burst} onShowShots={() => gallery.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} />
    </section>
  )
}
