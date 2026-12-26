import { Link } from '@tanstack/react-router'
import { CameraIcon, LoaderCircleIcon, PersonStandingIcon, PlusIcon, ScanLineIcon, SlidersHorizontalIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { isNsfwPose } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { poseName, t, term } from '@/i18n'
import { burstJobs, depthJob, patchPose, patchSet, photoAspect, type PoseSet, removePose, setAllDepth, setAllFraming, type Shot } from '@/lib/photoshoot'
import { poseHasDepth, poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { loadImage } from '@/services/aiShared'
import { deleteSet, newSet, updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { FramingSelect } from './FramingChoice'
import { PoseEditor } from './PoseEditor'
import { useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  sets: PoseSet[]
  set: PoseSet | null
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
  onZoom: OpenZoom
}

export function PoseSetPanel({ sets, set, shots, canShoot, start, onZoom }: Props) {
  const { recipe, apiConfig, safeMode } = useStudio()
  const family = promptFamily(apiConfig)
  const { statesOf } = useQueue()
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const hidden = (set?.poses.length ?? 0) - poses.length
  const setBusy = set ? statesOf((target) => 'setId' in target && target.setId === set.id).length > 0 : false
  const depthReady = poses.filter(poseHasDepth)
  const sameFraming = poses.every((pose) => pose.framing === poses[0].framing)
  const [edited, setEdited] = useState<string | null>(null)
  const open = poses.find((pose) => pose.id === edited)

  const createDepth = async (pose: PoseItem) => {
    if (!set) return
    const { width, height } = await loadImage(pose.原图)
    void start('pose', (config) => [depthJob(set.id, pose, photoAspect(width, height), config)])
  }

  return (
    <Section
      id="shoot-poses"
      step={set ? 4 : 2}
      title={t('姿势选组')}
      desc={t('把多个姿势放进一个选组，连拍时按这里的顺序逐个生成。')}
      className="@lg/section:grid-cols-1"
      actions={<Button size="sm" variant="outline" onClick={() => void newSet()}><PlusIcon />{t('新建选组')}</Button>}
    >
      {sets.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {sets.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === set?.id}
              onClick={() => void updatePhotoshoot((state) => ({ ...state, activeId: item.id }))}
              className={cn('max-w-48 truncate rounded-full px-3 py-1.5 text-xs font-medium transition', item.id === set?.id ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:text-foreground')}
            >
              {item.name} ({item.poses.length})
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" asChild><Link to="/poses"><PersonStandingIcon />{t('从姿势库添加')}</Link></Button>
        <Button size="sm" variant="outline" asChild><Link to="/extractor" search={{ tab: 'poses' }}><ScanLineIcon />{t('从照片提取')}</Link></Button>
        {set && (
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <Input value={set.name} aria-label={t('选组名称')} title={t('选组名称')} className="h-8 w-40 bg-background" onChange={(e) => void updatePhotoshoot((state) => patchSet(state, set.id, { name: e.target.value }))} />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('删除选组')}
              title={t('删除选组')}
              disabled={setBusy}
              onClick={() => {
                if (window.confirm(t('删除选组「{name}」及其中的全部写真？此操作无法撤销。', { name: set.name }))) void deleteSet(set.id)
              }}
            >
              <Trash2Icon />
            </Button>
          </div>
        )}
      </div>

      {set && poses.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl bg-background p-3 text-sm">
          <span className="font-medium">{t('一次设置全部姿势')}</span>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">{t('景别')}<FramingSelect label={t('全部景别')} value={sameFraming ? (poses[0].framing ?? 'full') : undefined} placeholder={t('各不相同')} onChange={(framing) => void updatePhotoshoot((state) => setAllFraming(state, set.id, framing))} /></label>
          {depthReady.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {t('姿势参考')}
              <div role="group" aria-label={t('姿势参考')} className="inline-flex rounded-lg bg-muted p-0.5">
                {[false, true].map((useDepth) => {
                  const on = depthReady.every((pose) => Boolean(pose.useDepth) === useDepth)
                  return <button key={String(useDepth)} type="button" aria-pressed={on} onClick={() => void updatePhotoshoot((state) => setAllDepth(state, set.id, useDepth))} className={cn('min-h-8 rounded-md px-3 font-medium transition', on ? 'bg-primary text-primary-foreground' : 'hover:text-foreground')}>{useDepth ? t('深度图') : t('白模')}</button>
                })}
              </div>
            </div>
          )}
        </div>
      )}
      {hidden > 0 && <p className="text-xs text-muted-foreground">{t('安全模式已隐藏 {n} 个 18+ 姿势，连拍时会跳过', { n: hidden })}</p>}

      {set && poses.length > 0 ? (
        <ol className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @2xl/section:grid-cols-4">
          {poses.map((pose, i) => {
            const shotStates = statesOf((target) => target.kind === 'shot' && target.setId === set.id && target.poseId === pose.id)
            const depthStates = statesOf((target) => target.kind === 'depth' && target.setId === set.id && target.poseId === pose.id)
            const busy = shotStates.length + depthStates.length > 0
            const taken = shots.filter((shot) => shot.poseId === pose.id).length
            const status = shotStates.includes('active') ? t('拍摄中') : shotStates.includes('failed') ? t('失败') : shotStates.length ? t('排队 {n}', { n: shotStates.length }) : taken ? t('已拍 {n}', { n: taken }) : ''
            return (
              <li key={pose.id} className="flex min-w-0 flex-col gap-1.5 rounded-2xl bg-background p-2">
                <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-muted">
                  <button type="button" aria-label={t('编辑姿势：{name}', { name: poseName(pose) })} onClick={() => setEdited(pose.id)} className="block h-full w-full">
                    <img src={referenceImageUrl(poseThumbPath(pose))} alt={poseName(pose)} loading="lazy" className="h-full w-full object-contain" />
                  </button>
                  <span className="absolute top-1.5 left-1.5 rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-white">{i + 1}</span>
                  <button
                    type="button"
                    aria-label={t('从选组移除：{name}', { name: poseName(pose) })}
                    disabled={busy}
                    onClick={() => void updatePhotoshoot((state) => removePose(state, set.id, pose.id))}
                    className="absolute top-1 right-1 flex size-9 items-center justify-center rounded-full bg-black/65 text-white hover:bg-destructive disabled:opacity-40"
                  >
                    <XIcon className="size-4" />
                  </button>
                  {status && (
                    <span className={cn('absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold', shotStates.includes('failed') ? 'bg-destructive text-white' : shotStates.length ? 'bg-primary text-primary-foreground' : 'bg-emerald-600 text-white')}>
                      {shotStates.includes('active') && <LoaderCircleIcon className="size-3 animate-spin motion-reduce:animate-none" />}
                      {status}
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 min-h-[2.6em] px-1 text-sm leading-snug font-medium [overflow-wrap:anywhere]" title={poseName(pose)}>{poseName(pose)}{pose.角度 ? ` · ${term(pose.角度)}` : ''}</p>
                <FramingSelect label={t('景别：{name}', { name: poseName(pose) })} value={pose.framing ?? 'full'} onChange={(framing) => void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, { framing }))} className="w-full min-w-0 text-xs" />
                <div className="mt-auto flex gap-1.5">
                  <Button variant="secondary" className="h-10 min-w-0 flex-1 px-2" disabled={!canShoot} onClick={() => void start('shot', (config) => burstJobs({ recipe, config, set, poses: [pose], perPose: 1 }))}>
                    <CameraIcon /><span className="truncate">{taken ? t('补拍') : t('只拍这张')}</span>
                  </Button>
                  <Button variant="outline" className="size-10 shrink-0 p-0" aria-label={t('编辑姿势：{name}', { name: poseName(pose) })} title={t('描述、景别与顺序')} onClick={() => setEdited(pose.id)}><SlidersHorizontalIcon /></Button>
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="rounded-xl bg-background px-4 py-8 text-center text-sm text-muted-foreground">{t('选组还是空的。从姿势库添加，或从照片提取姿势。')}</p>
      )}
      {set && open && (
        <PoseEditor set={set} poses={poses} pose={open} family={family} depth={statesOf((target) => target.kind === 'depth' && target.setId === set.id && target.poseId === open.id)[0]} onShow={setEdited} onZoom={onZoom} onDepth={() => void createDepth(open)} />
      )}
    </Section>
  )
}
