import { CameraIcon, LoaderCircleIcon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { type BurstBlocker, burstJobs, patchSet, type PoseSet, type Shot, SHOTS_PER_POSE } from '@/lib/photoshoot'
import { canBeAdult, canSetAge, promptFamily } from '@/lib/shotPrompt'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig } from '@/types/gallery'
import { batchIndex } from '@/lib/generationBatch'
import { cn } from '@/lib/utils'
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
  const all = build(apiConfig)
  const missing = build(apiConfig, true)
  const references = blockers.filter((item) => item.kind === 'reference').map((item) => t(item.text))
  return {
    build, all, missing,
    blocked: blockers.length > 0 || Boolean(activeTask) || isGenerating || checking,
    /** What the user still has to choose. */
    needs: [references.length > 0 && t('还需要选择：{list}', { list: references.join(t('、')) }), !poses.length && t('还需要至少一个姿势')].filter((item) => item !== false),
  }
}

function StartButton({ burst, start, checking, className }: { burst: ReturnType<typeof useBurst>; start: StartJobs; checking: boolean; className?: string }) {
  return (
    <Button className={cn('h-auto min-h-11 font-semibold whitespace-normal', className)} disabled={!burst.all.length || burst.blocked} onClick={() => void start('shot', burst.build)}>
      {checking ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <CameraIcon />}{checking ? t('正在检查 ComfyUI…') : t('开始连拍（{n} 张）', { n: burst.all.length })}
    </Button>
  )
}

/** Keeps start and progress within reach on small screens while the panel itself is out of view. */
export function BurstBar({ onShowShots, ...props }: Omit<Props, 'startError'> & { onShowShots: () => void }) {
  const { batch, jobs, generationProgress, resumeBatch } = useStudio()
  const burst = useBurst(props)
  const waiting = batch?.status === 'paused' || batch?.status === 'failed'
  const percent = jobs.length > 0 ? generationProgress?.percent : undefined
  return (
    <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 lg:hidden [@media(max-height:30rem)]:static">
      <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/95 p-2 shadow-lg backdrop-blur-md">
        {batch ? (
          <>
            <div className="min-w-0 flex-1 pl-2 text-sm">
              <div className="truncate font-medium">
                {batch.status === 'paused' ? t('批量生成已暂停') : batch.status === 'failed' ? t('第 {n} 张生成失败', { n: batchIndex(batch) + 1 }) : t('正在生成第 {n} 张', { n: batchIndex(batch) + 1 })}
              </div>
              <div className="truncate text-xs text-muted-foreground tabular-nums">{t('已保存 {saved} / {total}', { saved: batch.saved, total: batch.total })}{!waiting && percent !== undefined && ` · ${t('当前步骤 {n}%', { n: percent })}`}</div>
            </div>
            {waiting && <Button className="min-h-11" onClick={resumeBatch}>{batch.status === 'failed' ? t('重试并继续') : t('继续生成')}</Button>}
            <Button variant="outline" className="min-h-11" onClick={onShowShots}>{t('查看成片')}</Button>
          </>
        ) : (
          <>
            {burst.needs.length > 0 && <p className="min-w-0 flex-1 pl-2 text-xs text-muted-foreground">{burst.needs.join(' ')}</p>}
            <StartButton burst={burst} start={props.start} checking={props.checking} className={burst.needs.length ? 'shrink-0' : 'w-full'} />
          </>
        )}
      </div>
    </div>
  )
}

export function BurstPanel({ set, shots, blockers, start, checking, startError }: Props) {
  const { batch, recipe, apiConfig } = useStudio()
  const burst = useBurst({ set, shots, blockers, checking })
  const { build, all, missing } = burst

  return (
    <Section title={t('连拍')} desc={t('按选组顺序逐个姿势生成，每完成一张立即保存。')} className="@lg/section:grid-cols-1">
      {batch ? <QueueStatus /> : (
        <>
          {set && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t('每个姿势')}</span>
              <Select value={String(set.shotsPerPose)} onValueChange={(value) => void updatePhotoshoot((state) => patchSet(state, set.id, { shotsPerPose: Number(value) }))}>
                <SelectTrigger aria-label={t('每个姿势的张数')} className="bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{SHOTS_PER_POSE.map((n) => <SelectItem key={n} value={String(n)}>{t('{n} 张', { n })}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {set && canSetAge(recipe) && (
            <div className="grid gap-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span>{t('模特年龄')}</span>
                <Select value={set.age ?? 'young'} onValueChange={(value) => void updatePhotoshoot((state) => patchSet(state, set.id, { age: value === 'old' ? 'old' : undefined }))}>
                  <SelectTrigger aria-label={t('模特年龄')} className="bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="young">{t('年轻（约 20 岁）')}</SelectItem>
                    <SelectItem value="old">{t('年长（约 50 岁）')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {set.prompts?.[promptFamily(apiConfig)] !== undefined && <p className="text-xs text-muted-foreground">{t('连拍提示词已手动修改，年龄设置不会生效。点提示词的「重置」即可恢复。')}</p>}
            </div>
          )}
          {set && canBeAdult(apiConfig) && (
            <div className="grid gap-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span>{t('身材比例')}</span>
                <Select value={set.body ?? 'adult'} onValueChange={(value) => void updatePhotoshoot((state) => patchSet(state, set.id, { body: value === 'drawing' ? 'drawing' : undefined }))}>
                  <SelectTrigger aria-label={t('身材比例')} className="bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="adult">{t('成人（约 160-175 cm）')}</SelectItem>
                    <SelectItem value="drawing">{t('与白模一致')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {set.body !== 'drawing' && <p className="text-xs text-muted-foreground">{t('姿势图会先调整为成人比例：头更小，身形更修长。')}</p>}
            </div>
          )}
          <StartButton burst={burst} start={start} checking={checking} className="w-full" />
          {missing.length > 0 && missing.length < all.length && (
            <Button variant="outline" className="h-auto min-h-9 w-full whitespace-normal" disabled={burst.blocked} onClick={() => void start('shot', (config) => build(config, true))}>
              {t('只拍缺少的（{n} 张）', { n: missing.length })}
            </Button>
          )}
          {burst.needs.map((text) => <p key={text} className="text-xs text-muted-foreground">{text}</p>)}
          {blockers.filter((item) => item.kind === 'message').map((item) => <p key={item.text} className="text-xs text-destructive">{t(item.text)}</p>)}
        </>
      )}
      <QueueProblems blockers={batch ? [] : blockers} startError={startError} />
    </Section>
  )
}
