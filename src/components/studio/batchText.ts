import { t } from '@/i18n'
import { batchIndex, type BatchProgress } from '@/lib/generationBatch'

/** What the queue is doing right now, in one line. */
export function batchText(batch: BatchProgress): string {
  const n = batchIndex(batch) + 1
  return {
    running: t('正在生成第 {n} 张', { n }),
    pausing: t('当前图片完成后暂停'),
    cancelling: t('当前图片完成后停止'),
    paused: t('批量生成已暂停'),
    failed: t('第 {n} 张生成失败', { n }),
  }[batch.status]
}
