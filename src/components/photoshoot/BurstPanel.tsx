import { CameraIcon, LoaderCircleIcon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { type BurstBlocker, burstJobs, patchSet, type PoseSet, type Shot, SHOTS_PER_POSE } from '@/lib/photoshoot'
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

export function BurstPanel({ set, shots, blockers, start, checking, startError }: Props) {
  const { recipe, apiConfig, safeMode, batch, activeTask, isGenerating } = useStudio()
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const build = (config: ApiConfig, onlyMissing = false) => (set ? burstJobs({ recipe, config, set, poses, shots, onlyMissing }) : [])
  const all = build(apiConfig)
  const missing = build(apiConfig, true)
  const missingReferences = blockers.filter((item) => item.kind === 'reference').map((item) => t(item.text))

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
          <Button className="h-11 w-full font-semibold" disabled={!all.length || blockers.length > 0 || Boolean(activeTask) || isGenerating || checking} onClick={() => void start('shot', build)}>
            {checking ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <CameraIcon />}{checking ? t('正在检查 ComfyUI…') : t('开始连拍（{n} 张）', { n: all.length })}
          </Button>
          {missing.length > 0 && missing.length < all.length && (
            <Button variant="outline" className="w-full" disabled={blockers.length > 0 || Boolean(activeTask) || isGenerating || checking} onClick={() => void start('shot', (config) => build(config, true))}>
              {t('只拍缺少的（{n} 张）', { n: missing.length })}
            </Button>
          )}
          {missingReferences.length > 0 && <p className="text-xs text-muted-foreground">{t('还需要选择：{list}', { list: missingReferences.join(t('、')) })}</p>}
          {!poses.length && <p className="text-xs text-muted-foreground">{t('还需要至少一个姿势')}</p>}
          {blockers.filter((item) => item.kind === 'message').map((item) => <p key={item.text} className="text-xs text-destructive">{t(item.text)}</p>)}
        </>
      )}
      <QueueProblems blockers={batch ? [] : blockers} startError={startError} />
    </Section>
  )
}
