import { createFileRoute } from '@tanstack/react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { Section } from '@/components/common/FormSection'
import { useImageZoom } from '@/components/common/useImageZoom'
import { BackgroundLibrary } from '@/components/backgrounds/BackgroundLibrary'
import { ScenePhotoPanel } from '@/components/extractor/ScenePhotoPanel'
import { QueueProblems, QueueStatus } from '@/components/photoshoot/QueueStatus'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { burstBlockers } from '@/lib/photoshoot'
import { promptFamily } from '@/lib/shotPrompt'
import { useExtractPrompts } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/backgrounds')({ staticData: { title: '背景库' }, component: BackgroundsPage })

function BackgroundsPage() {
  const { recipe, apiConfig, hydrated, activeTask, batch, jobs, isGenerating } = useStudio()
  const { state: prompts, loaded } = useExtractPrompts()
  const { start, checking, error } = useStartJobs()
  const zoom = useImageZoom()
  if (!hydrated || !loaded) return <Skeleton className="h-[540px] rounded-[22px]" />
  const blockers = burstBlockers(recipe, apiConfig).filter((item) => item.kind === 'key')
  const canGenerate = !checking && !blockers.length && (jobs.length > 0 ? batch?.status !== 'cancelling' : !batch && !activeTask && !isGenerating)
  return (
    <>
      <PageHeader title={t('背景库')} description={t('影棚与实景都保存在这里。测量空间后，人物会以真实大小站在里面。')} />
      <ScenePhotoPanel canGenerate={canGenerate} templateFor={(config) => prompts[`scene:${promptFamily(config)}`]} start={start} onZoom={zoom.open} cleanFirst={false} />
      {(batch || error || checking) && (
        <Section title={t('生成队列')} className="@lg/section:grid-cols-1">
          {batch ? <QueueStatus /> : checking && <p className="text-xs text-muted-foreground">{t('正在检查 ComfyUI…')}</p>}
          <QueueProblems blockers={batch ? [] : blockers} startError={error} />
        </Section>
      )}
      <BackgroundLibrary onZoom={zoom.open} />
      {zoom.viewer}
    </>
  )
}
