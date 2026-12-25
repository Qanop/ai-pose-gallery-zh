import { DownloadIcon, LoaderCircleIcon, Trash2Icon, WandSparklesIcon } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { ImageViewer } from '@/components/common/ImageViewer'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { poseName, t } from '@/i18n'
import type { PoseSet, Shot } from '@/lib/photoshoot'
import { poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { deleteShot, useShotImage } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { FixShotDialog } from './FixShotDialog'
import { type JobState, useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  set: PoseSet
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
}

export function ShotGallery({ set, shots, canShoot, start }: Props) {
  const { statesOf } = useQueue()
  const [fixing, setFixing] = useState<Shot | null>(null)
  const [viewingId, setViewingId] = useState('')
  const fixingPose = set.poses.find((pose) => pose.id === fixing?.poseId)
  const queued = set.poses.map((pose) => ({ pose, states: statesOf((target) => target.kind === 'shot' && target.setId === set.id && target.poseId === pose.id) }))
  if (!shots.length && !queued.some(({ states }) => states.length)) return null

  // Same order as the pose group, new images last; shots of removed poses go to the end.
  const byTime = [...shots].sort((a, b) => a.createdAt - b.createdAt)
  const groups = queued.map(({ pose, states }) => ({ pose, states, shots: byTime.filter((shot) => shot.poseId === pose.id) }))
  const orphans = byTime.filter((shot) => !set.poses.some((pose) => pose.id === shot.poseId))
  const sorted = [...groups.flatMap((group) => group.shots), ...orphans]
  const nameOf = (shot: Shot) => { const pose = set.poses.find((item) => item.id === shot.poseId); return pose ? poseName(pose) : shot.poseName }
  const fixOf = (shot: Shot) => (canShoot && set.poses.some((pose) => pose.id === shot.poseId) ? () => setFixing(shot) : undefined)
  const card = (shot: Shot) => <ShotCard key={shot.id} shot={shot} name={nameOf(shot)} onZoom={() => setViewingId(shot.id)} onFix={fixOf(shot)} />
  const viewing = sorted.findIndex((shot) => shot.id === viewingId)
  const step = (by: number) => setViewingId(sorted[(viewing + by + sorted.length) % sorted.length].id)

  return (
    <Section title={t('写真成片（{n}）', { n: shots.length })} className="grid-cols-2 @lg/section:grid-cols-3 @3xl/section:grid-cols-4">
      {groups.map(({ pose, states, shots: taken }) => (
        <Fragment key={pose.id}>
          {taken.map(card)}
          {states.map((state, i) => <PendingShot key={`${pose.id}-${taken.length + i}`} pose={pose} state={state} />)}
        </Fragment>
      ))}
      {orphans.map(card)}
      {viewing >= 0 && !fixing && (
        <ShotViewer
          shot={sorted[viewing]}
          title={`${nameOf(sorted[viewing])} (${viewing + 1}/${sorted.length})`}
          onStep={sorted.length > 1 ? step : undefined}
          onFix={fixOf(sorted[viewing])}
          onClose={() => setViewingId('')}
        />
      )}
      {fixing && fixingPose && (
        <FixShotDialog
          key={fixing.id}
          shot={fixing}
          set={set}
          pose={fixingPose}
          start={start}
          onClose={(started) => {
            setFixing(null)
            // Back to the gallery, where the new image is loading; without a new image, back to the preview.
            if (started) setViewingId('')
          }}
        />
      )}
    </Section>
  )
}

/** Place of an image that is still waiting or being made, with the pose it will show. */
function PendingShot({ pose, state }: { pose: PoseItem; state: JobState }) {
  const { generationProgress } = useStudio()
  const active = state === 'active'
  const percent = active ? generationProgress?.percent : undefined
  const status = active ? (percent === undefined ? t('生成中…') : t('当前步骤 {n}%', { n: percent })) : state === 'failed' ? t('失败') : t('排队中')
  return (
    <div className={cn('min-w-0 rounded-2xl bg-background p-2 ring-2', active ? 'ring-primary' : state === 'failed' ? 'ring-destructive' : 'ring-border')}>
      <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-muted">
        <img src={referenceImageUrl(poseThumbPath(pose))} alt="" className={cn('h-full w-full object-contain opacity-25', active && 'animate-pulse motion-reduce:animate-none')} />
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-medium">
          {active && <LoaderCircleIcon className="size-7 animate-spin motion-reduce:animate-none" />}
          <span className="rounded-full bg-background/90 px-3 py-1 text-xs">{status}</span>
        </div>
      </div>
      <div className="mt-2 truncate text-xs font-medium" title={poseName(pose)}>{poseName(pose)}</div>
    </div>
  )
}

function ShotCard({ shot, name, onZoom, onFix }: { shot: Shot; name: string; onZoom: () => void; onFix?: () => void }) {
  const { url, extension } = useShotImage(shot.id)
  return (
    <div className="min-w-0 rounded-2xl bg-background p-2">
      {url ? (
        <button type="button" aria-label={t('放大：{name}', { name })} onClick={onZoom} className="block aspect-3/4 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
          <img src={url} alt={name} className="h-full w-full object-contain" />
        </button>
      ) : <Skeleton className="aspect-3/4 rounded-xl" />}
      <div className="mt-2 truncate text-xs font-medium" title={name}>{name}</div>
      <div className="mt-1.5 flex gap-1">
        <Button size="sm" variant="outline" className="flex-1" disabled={!onFix} onClick={onFix}><WandSparklesIcon />{t('修正')}</Button>
        <Button size="icon-sm" variant="outline" asChild><a href={url || undefined} download={`photoshoot-${shot.id}.${extension}`} aria-label={t('下载')}><DownloadIcon /></a></Button>
        <Button size="icon-sm" variant="ghost" aria-label={t('删除成片：{name}', { name })} onClick={() => { if (window.confirm(t('删除这张成片？此操作无法撤销。'))) void deleteShot(shot.id) }}><Trash2Icon /></Button>
      </div>
    </div>
  )
}

/** Large view of one shot. Fix replaces it for a moment; closing Fix comes back here. */
function ShotViewer({ shot, title, onStep, onFix, onClose }: { shot: Shot; title: string; onStep?: (by: number) => void; onFix?: () => void; onClose: () => void }) {
  const { url } = useShotImage(shot.id)
  return (
    <ImageViewer
      open
      imageUrl={url}
      title={title}
      onOpenChange={(open) => !open && onClose()}
      onPrevious={onStep && (() => onStep(-1))}
      onNext={onStep && (() => onStep(1))}
      actions={<Button variant="outline" className="min-h-11" disabled={!onFix} onClick={onFix}><WandSparklesIcon />{t('修正')}</Button>}
    />
  )
}
