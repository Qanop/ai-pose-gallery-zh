import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { batchIndex } from '@/lib/generationBatch'
import { useStudio } from '@/store/studioStore'
import { batchText } from './batchText'

/** Progress and controls of the one generation queue, shared by the studio and the photoshoot page. */
export function BatchStatus() {
  const { batch, jobs, pauseBatch, resumeBatch, cancelBatch, skipFailed } = useStudio()
  if (!batch) return null

  const { saved, total, status } = batch
  const position = batchIndex(batch) + 1
  const waiting = status === 'paused' || status === 'failed'
  return (
    <div className="min-w-0 space-y-3">
      <div role="status" className="flex flex-wrap justify-between gap-2 text-sm">
        <span>{batchText(batch)}</span>
        <span className="tabular-nums text-muted-foreground">{t('已保存 {saved} / {total}', { saved, total })}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {waiting && (
          <Button className="min-h-11" onClick={resumeBatch}>
            {status === 'failed' ? t('重试并继续') : t('继续生成')}
          </Button>
        )}
        {status === 'failed' && jobs.length > 1 && position < total && (
          <Button variant="outline" className="min-h-11" onClick={skipFailed}>{t('跳过这张')}</Button>
        )}
        {status === 'running' && position < total && (
          <Button variant="outline" className="min-h-11" onClick={pauseBatch}>{t('暂停队列')}</Button>
        )}
        {status !== 'cancelling' && (waiting || position < total) && (
          <Button variant="outline" className="min-h-11" onClick={cancelBatch}>{t('取消剩余任务')}</Button>
        )}
      </div>
    </div>
  )
}
