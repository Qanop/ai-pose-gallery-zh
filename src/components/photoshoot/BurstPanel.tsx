import { CameraIcon, LoaderCircleIcon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { batchText } from '@/components/studio/batchText'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type BurstBlocker, burstJobs, patchSet, type PoseSet, type Shot, SHOTS_PER_POSE } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig } from '@/types/gallery'
import { QueueProblems, QueueStatus } from './QueueStatus'
import type { StartJobs } from './useStartJobs'

interface Props {
  set: PoseSet | null
  shots: Shot[]
  blockers: BurstBlocker[]
  start: StartJobs
  checking: boolean
  startError: string
}

function useBurst({ set, shots, blockers, checking }: Pick<Props, 'set' | 'shots' | 'blockers' | 'checking'>) {
  const { recipe, apiConfig, safeMode, activeTask, isGenerating } = useStudio()
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const build = (config: ApiConfig, onlyMissing = false) => (set ? burstJobs({ recipe, config, set, poses, shots, onlyMissing }) : [])
  const references = blockers.filter((item) => item.kind === 'reference').map((item) => t(item.text))
  return {
    build, all: build(apiConfig), missing: build(apiConfig, true),
    blocked: blockers.length > 0 || Boolean(activeTask) || isGenerating || checking,
    /** What the user still has to choose. */
    needs: [references.length > 0 && t('还需要选择：{list}', { list: references.join(t('、')) }), !poses.length && t('还需要至少一个姿势')].filter((item) => item !== false),
  }
}

function StartButton({ burst, start, checking, className }: { burst: ReturnType<typeof useBurst>; start: StartJobs; checking: boolean; className?: string }) {
  return (
    <Button data-apply size="lg" className={cn('h-auto min-h-12 rounded-xl text-[0.9375rem] font-semibold whitespace-normal disabled:bg-white/10 disabled:text-white/60 disabled:opacity-100', className)} disabled={!burst.all.length || burst.blocked} onClick={() => void start('shot', burst.build)}>
      {checking ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <CameraIcon />}{checking ? t('正在检查 ComfyUI…') : t('开始连拍（{n} 张）', { n: burst.all.length })}
    </Button>
  )
}

/** Keeps start and progress within reach on small screens, where the settings and the shots are below each other. */
export function BurstBar({ onShowShots, ...props }: Omit<Props, 'startError'> & { onShowShots: () => void }) {
  const { batch, jobs, generationProgress, resumeBatch } = useStudio()
  const burst = useBurst(props)
  const waiting = batch?.status === 'paused' || batch?.status === 'failed'
  const percent = jobs.length > 0 ? generationProgress?.percent : undefined
  return (
    <div className="sticky bottom-0 z-30 order-last p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @3xl:hidden [@media(max-height:30rem)]:static">
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-(--stage) p-2 shadow-lg">
        {batch ? (
          <>
            <div className="min-w-0 flex-1 pl-2 text-sm">
              <div className="truncate font-medium">{batchText(batch)}</div>
              <div className="truncate text-xs text-muted-foreground tabular-nums">{t('已保存 {saved} / {total}', { saved: batch.saved, total: batch.total })}{!waiting && percent !== undefined && ` · ${t('当前步骤 {n}%', { n: percent })}`}</div>
            </div>
            {waiting && <Button className="min-h-11" onClick={resumeBatch}>{batch.status === 'failed' ? t('重试并继续') : t('继续生成')}</Button>}
          </>
        ) : (
          <>
            {burst.needs.length > 0 && <p className="min-w-0 flex-1 pl-2 text-xs text-muted-foreground">{burst.needs.join(' ')}</p>}
            <StartButton burst={burst} start={props.start} checking={props.checking} className={burst.needs.length ? 'shrink-0' : 'min-w-0 flex-1'} />
          </>
        )}
        {props.shots.length > 0 && <Button variant="ghost" className="min-h-11 bg-background" onClick={onShowShots}>{t('查看成片')}</Button>}
      </div>
    </div>
  )
}

/** Below the settings of every tool: how many, start, and what stands in the way. */
export function BurstPanel({ set, shots, blockers, start, checking, startError }: Props) {
  const { batch } = useStudio()
  const burst = useBurst({ set, shots, blockers, checking })
  const { build, all, missing } = burst
  return (
    <div className="grid min-w-0 gap-2.5">
      {batch ? <QueueStatus /> : (
        <>
          {set && (
            <div className="flex items-center justify-between gap-3">
              <span id="per-pose" className="text-sm">{t('每个姿势拍几张')}</span>
              <div role="group" aria-labelledby="per-pose" className="flex gap-1 rounded-xl bg-background p-1">
                {SHOTS_PER_POSE.map((n) => <button key={n} type="button" aria-pressed={set.shotsPerPose === n} onClick={() => void updatePhotoshoot((state) => patchSet(state, set.id, { shotsPerPose: n }))} className={cn('h-9 w-10 rounded-lg text-sm font-medium tabular-nums transition outline-none focus-visible:ring-3 focus-visible:ring-ring', set.shotsPerPose === n ? 'bg-white/16' : 'text-muted-foreground hover:text-foreground')}>{n}</button>)}
              </div>
            </div>
          )}
          <StartButton burst={burst} start={start} checking={checking} className="hidden w-full @3xl:inline-flex" />
          {missing.length > 0 && missing.length < all.length && (
            <Button variant="ghost" className="h-auto min-h-10 w-full bg-background whitespace-normal" disabled={burst.blocked} onClick={() => void start('shot', (config) => build(config, true))}>{t('只拍缺少的（{n} 张）', { n: missing.length })}</Button>
          )}
          {burst.needs.map((text) => <p key={text} className="text-center text-xs text-muted-foreground">{text}</p>)}
          {blockers.filter((item) => item.kind === 'message').map((item) => <p key={item.text} className="text-xs text-red-300">{t(item.text)}</p>)}
        </>
      )}
      <QueueProblems blockers={batch ? [] : blockers} startError={startError} />
    </div>
  )
}
