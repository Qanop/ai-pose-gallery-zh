import { Link } from '@tanstack/react-router'
import { CameraIcon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import { BatchStatus } from '@/components/studio/BatchStatus'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { type BurstBlocker, burstJobs, patchSet, type PoseSet, type Shot, SHOTS_PER_POSE } from '@/lib/photoshoot'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'

export function BurstPanel({ set, shots, blockers }: { set: PoseSet | null; shots: Shot[]; blockers: BurstBlocker[] }) {
  const { recipe, apiConfig, safeMode, batch, jobs, activeTask, isGenerating, generationError, generationProgress, enqueueJobs } = useStudio()
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const all = set ? burstJobs({ recipe, config: apiConfig, set, poses }) : []
  const missing = set ? burstJobs({ recipe, config: apiConfig, set, poses, shots, onlyMissing: true }) : []
  const missingReferences = blockers.filter((item) => item.kind === 'reference').map((item) => t(item.text))
  const stuckTask = activeTask && !batch && !isGenerating

  return (
    <Section title={t('连拍')} desc={t('按选组顺序逐个姿势生成，每完成一张立即保存。')} className="@lg/section:grid-cols-1">
      {batch ? (
        <>
          <BatchStatus />
          {jobs.length > 0 && generationProgress && <p className="text-xs text-muted-foreground">{t(generationProgress.message)}</p>}
          <p className="text-xs text-muted-foreground">{t('可以切换页面；刷新会清空尚未提交的图片，已完成的不受影响。')}</p>
        </>
      ) : (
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
          <Button className="h-11 w-full font-semibold" disabled={!all.length || blockers.length > 0 || Boolean(activeTask) || isGenerating} onClick={() => enqueueJobs(all)}>
            <CameraIcon />{t('开始连拍（{n} 张）', { n: all.length })}
          </Button>
          {missing.length > 0 && missing.length < all.length && (
            <Button variant="outline" className="w-full" disabled={blockers.length > 0 || Boolean(activeTask) || isGenerating} onClick={() => enqueueJobs(missing)}>
              {t('只拍缺少的（{n} 张）', { n: missing.length })}
            </Button>
          )}
          {missingReferences.length > 0 && <p className="text-xs text-muted-foreground">{t('还需要选择：{list}', { list: missingReferences.join(t('、')) })}</p>}
          {!poses.length && <p className="text-xs text-muted-foreground">{t('还需要至少一个姿势')}</p>}
          {blockers.filter((item) => item.kind === 'message').map((item) => <p key={item.text} className="text-xs text-destructive">{t(item.text)}</p>)}
          {blockers.some((item) => item.kind === 'key') && <Button variant="outline" size="sm" asChild><Link to="/settings">{t('配置 API Key')}</Link></Button>}
        </>
      )}
      {generationError && !isGenerating && <p role="alert" className="max-h-40 overflow-y-auto rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-xs whitespace-pre-wrap text-destructive [overflow-wrap:anywhere]">{t(generationError)}</p>}
      {stuckTask && <Button variant="outline" asChild><Link to="/studio">{t('有待确认的任务，去合成台处理')}</Link></Button>}
    </Section>
  )
}
