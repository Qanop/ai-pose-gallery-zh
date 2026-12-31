import { Link } from '@tanstack/react-router'
import { LoaderCircleIcon, PersonStandingIcon, ScanLineIcon, Trash2Icon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { poseName, t, term } from '@/i18n'
import { burstJobs, depthJob, patchSet, photoAspect, type PoseSet, setAllDepth, setAllFraming, type Shot } from '@/lib/photoshoot'
import { poseHasDepth, shownPose, referenceImageUrl } from '@/lib/recipeImages'
import { promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { loadImage } from '@/services/aiShared'
import { deleteSet, updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { FramingSelect } from './FramingChoice'
import { PoseSettings } from './PoseSettings'
import { useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  set: PoseSet
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
  /** The pose whose settings are open. */
  poseId: string | null
  onPose: (id: string | null) => void
  onZoom: OpenZoom
}

/** The poses of a group in the order they are shot, or the settings of one of them. */
export function PoseSetPanel({ set, shots, canShoot, start, poseId, onPose, onZoom }: Props) {
  const { recipe, apiConfig, safeMode } = useStudio()
  const { statesOf } = useQueue()
  const poses = set.poses.filter((pose) => !safeMode || !isNsfwPose(pose))
  const hidden = set.poses.length - poses.length
  const setBusy = statesOf((target) => 'setId' in target && target.setId === set.id).length > 0
  const depthReady = poses.filter(poseHasDepth)
  const sameFraming = poses.every((pose) => pose.framing === poses[0].framing)
  const statesFor = (kind: 'shot' | 'depth', id: string) => statesOf((target) => target.kind === kind && target.setId === set.id && target.poseId === id)
  const takenOf = (id: string) => shots.filter((shot) => shot.poseId === id).length

  const createDepth = async (pose: PoseItem) => {
    const { width, height } = await loadImage(pose.原图)
    void start('pose', (config) => [depthJob(set.id, pose, photoAspect(width, height), config)])
  }

  const open = poses.find((pose) => pose.id === poseId)
  if (open) {
    const depth = statesFor('depth', open.id)[0]
    return (
      <PoseSettings key={open.id} config={apiConfig} set={set} poses={poses} pose={open} family={promptFamily(apiConfig)} taken={takenOf(open.id)} depth={depth} busy={Boolean(depth) || statesFor('shot', open.id).length > 0} onShow={onPose} onZoom={onZoom} onDepth={() => void createDepth(open)}
        onShoot={canShoot ? () => void start('shot', (config) => burstJobs({ recipe, config, set, poses: [open], perPose: 1 })) : undefined} />
    )
  }
  return (
    <Section
      title={t('姿势选组')}
      desc={t('连拍时按这里的顺序逐个生成。点击一个姿势，设置景别、描述与参考。')}
      actions={(
        <>
          <Button size="sm" variant="ghost" className="min-h-9 bg-background" asChild><Link to="/poses"><PersonStandingIcon />{t('从姿势库添加')}</Link></Button>
          <Button size="sm" variant="ghost" className="min-h-9 bg-background" asChild><Link to="/extractor" search={{ tab: 'poses' }}><ScanLineIcon />{t('从照片提取')}</Link></Button>
        </>
      )}
    >
      {hidden > 0 && <p className="text-xs text-muted-foreground">{t('安全模式已隐藏 {n} 个 18+ 姿势，连拍时会跳过', { n: hidden })}</p>}
      {poses.length > 0 ? (
        <ol className="grid grid-cols-3 gap-2">
          {poses.map((pose, i) => {
            const states = statesFor('shot', pose.id), taken = takenOf(pose.id), failed = states.includes('failed')
            const status = states.includes('active') ? t('拍摄中') : failed ? t('失败') : states.length ? t('排队 {n}', { n: states.length }) : taken ? t('已拍 {n}', { n: taken }) : ''
            const name = `${poseName(pose)}${pose.角度 ? ` · ${term(pose.角度)}` : ''}`
            return (
              <li key={pose.id} className="min-w-0">
                <button type="button" aria-label={t('编辑姿势：{name}', { name })} title={name} onClick={() => onPose(pose.id)} className="group relative block aspect-3/4 w-full overflow-hidden rounded-xl bg-white outline-none focus-visible:ring-3 focus-visible:ring-ring">
                  <img src={referenceImageUrl(shownPose(pose))} alt="" loading="lazy" className="h-full w-full object-contain transition group-hover:scale-105 motion-reduce:transition-none" />
                  <span className="absolute top-1.5 left-1.5 min-w-5 rounded-md bg-black/70 px-1 text-center text-xs font-semibold text-white tabular-nums">{i + 1}</span>
                  {status && <span className={cn('absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-md px-1 py-0.5 text-[0.6875rem] font-medium', failed ? 'bg-destructive text-white' : states.length ? 'bg-primary text-primary-foreground' : 'bg-black/70 text-white')}>{states.includes('active') && <LoaderCircleIcon className="size-3 animate-spin motion-reduce:animate-none" />}{status}</span>}
                </button>
              </li>
            )
          })}
        </ol>
      ) : <p className="rounded-xl bg-background px-4 py-8 text-center text-sm text-pretty text-muted-foreground">{t('选组还是空的。从姿势库添加，或从照片提取姿势。')}</p>}
      {poses.length > 1 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">{t('一次设置全部姿势')}</h3>
          <div className="space-y-1.5">
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-background pr-1.5 pl-3 text-sm">{t('景别')}<FramingSelect label={t('全部景别')} value={sameFraming ? (poses[0].framing ?? 'full') : undefined} placeholder={t('各不相同')} className="max-w-48 border-0" onChange={(framing) => void updatePhotoshoot((state) => setAllFraming(state, set.id, framing))} /></div>
            {depthReady.length > 0 && (
              <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-background pr-1.5 pl-3 text-sm">
                {t('姿势参考')}
                <div role="group" aria-label={t('姿势参考')} className="inline-flex gap-1">
                  {[false, true].map((useDepth) => {
                    const on = depthReady.every((pose) => Boolean(pose.useDepth) === useDepth)
                    return <button key={String(useDepth)} type="button" aria-pressed={on} onClick={() => void updatePhotoshoot((state) => setAllDepth(state, set.id, useDepth))} className={cn('min-h-8 rounded-md px-3 text-xs font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', on ? 'bg-white/16' : 'text-muted-foreground hover:text-foreground')}>{useDepth ? t('深度图') : t('白模')}</button>
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <div>
        <label htmlFor="set-name" className="mb-2 block text-sm font-medium">{t('选组名称')}</label>
        <div className="flex gap-1.5">
          <Input id="set-name" value={set.name} className="h-10 bg-background" onChange={(e) => void updatePhotoshoot((state) => patchSet(state, set.id, { name: e.target.value }))} />
          <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label={t('删除选组')} title={t('删除选组')} disabled={setBusy}
            onClick={() => { if (window.confirm(t('删除选组「{name}」及其中的全部写真？此操作无法撤销。', { name: set.name }))) void deleteSet(set.id) }}><Trash2Icon /></Button>
        </div>
      </div>
    </Section>
  )
}
