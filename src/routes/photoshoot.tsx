import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { ImageViewer } from '@/components/common/ImageViewer'
import { PageHeader } from '@/components/common/PageHeader'
import { BurstPanel } from '@/components/photoshoot/BurstPanel'
import { ModelPanel } from '@/components/photoshoot/ModelPanel'
import { PhotoPosePanel } from '@/components/photoshoot/PhotoPosePanel'
import { PromptPanel } from '@/components/photoshoot/PromptPanel'
import { PoseSetPanel } from '@/components/photoshoot/PoseSetPanel'
import { ShotGallery } from '@/components/photoshoot/ShotGallery'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { ModelSettings } from '@/components/studio/ModelSettings'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { activeSet, burstBlockers } from '@/lib/photoshoot'
import { shotPromptTemplate } from '@/lib/shotPrompt'
import { usePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/photoshoot')({
  staticData: { title: '写真连拍' },
  component: PhotoshootPage,
})

function PhotoshootPage() {
  const { recipe, apiConfig, hydrated, activeTask, batch, jobs, isGenerating } = useStudio()
  const { state, loaded } = usePhotoshoot()
  const { start, checking, error } = useStartJobs()
  const [zoomUrl, setZoomUrl] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)

  if (!hydrated || !loaded) return <Skeleton className="h-[540px] rounded-[22px]" />

  const set = activeSet(state)
  const shots = set ? state.shots.filter((shot) => shot.setId === set.id) : []
  const blockers = burstBlockers(recipe, apiConfig)
  // A photoshoot queue accepts more work; anything else must finish first.
  const queueOpen = !checking && uploading === null && (jobs.length > 0 ? batch?.status !== 'cancelling' : !batch && !activeTask && !isGenerating)
  const canShoot = queueOpen && blockers.length === 0
  const hasKey = !blockers.some((item) => item.kind === 'key')

  return (
    <>
      <PageHeader title={t('写真连拍')} description={t('选好模特、服装和一组姿势，一次连拍整组。')} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <ModelPanel />
          <PoseSetPanel sets={state.sets} set={set} shots={shots} canShoot={canShoot} start={start} onZoom={setZoomUrl} />
          <PhotoPosePanel canGenerate={queueOpen && hasKey} start={start} onZoom={setZoomUrl} />
          <ModelSettings title={t('4. 模型与参数')} prompt={shotPromptTemplate(recipe, apiConfig)} showAdvanced={showAdvanced} onAdvancedChange={setShowAdvanced} onPreview={setZoomUrl} onUploadingChange={setUploading} />
          <PromptPanel set={set} />
        </div>
        <div className="min-w-0 lg:sticky lg:top-16 lg:col-span-4 lg:self-start">
          <BurstPanel set={set} shots={shots} blockers={blockers} start={start} checking={checking} startError={error} />
        </div>
      </div>
      {set && <ShotGallery set={set} shots={shots} canShoot={canShoot} start={start} onZoom={setZoomUrl} />}
      <ImageViewer imageUrl={zoomUrl} open={Boolean(zoomUrl)} onOpenChange={(open) => !open && setZoomUrl('')} />
    </>
  )
}
