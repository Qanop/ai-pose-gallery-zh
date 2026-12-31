import { Link } from '@tanstack/react-router'
import { BatchStatus } from '@/components/studio/BatchStatus'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { BurstBlocker } from '@/lib/photoshoot'
import { PROVIDER_META } from '@/services/aiShared'
import { useStudio } from '@/store/studioStore'

/** The running queue: progress, controls and what a page refresh would lose. */
export function QueueStatus() {
  const { jobs, generationProgress } = useStudio()
  return (
    <>
      <BatchStatus />
      {jobs.length > 0 && generationProgress && <p className="text-xs text-muted-foreground">{generationProgress.stage === 'upload' ? t('正在准备姿势与场景，连拍会先准备好全部姿势。') : generationProgress.percent === undefined ? t('正在执行工作流…') : t('当前步骤 {n}%', { n: generationProgress.percent })}</p>}
      <p className="text-xs text-muted-foreground">{t('可以切换页面；刷新会清空尚未提交的图片，已完成的不受影响。')}</p>
    </>
  )
}

/** Why nothing can start, or why the last image failed. */
export function QueueProblems({ blockers, startError }: { blockers: BurstBlocker[]; startError: string }) {
  const { apiConfig, batch, activeTask, isGenerating, generationError } = useStudio()
  const error = startError || generationError
  return (
    <>
      {blockers.some((item) => item.kind === 'key') && (
        <>
          <p className="text-xs text-destructive">{t('{name} 还没有 API Key。请先配置，或在「模型与参数」中改用本地 ComfyUI。', { name: t(PROVIDER_META[apiConfig.activeProvider].name) })}</p>
          <Button variant="outline" size="sm" asChild><Link to="/settings">{t('配置 API Key')}</Link></Button>
        </>
      )}
      {error && !isGenerating && <p role="alert" className="max-h-40 overflow-y-auto rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-xs whitespace-pre-wrap text-destructive [overflow-wrap:anywhere]">{t(error)}</p>}
      {activeTask && !batch && !isGenerating && <Button variant="outline" asChild><Link to="/studio">{t('有待确认的任务，去合成台处理')}</Link></Button>}
    </>
  )
}
