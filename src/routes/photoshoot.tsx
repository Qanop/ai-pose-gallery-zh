import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useImageZoom } from '@/components/common/useImageZoom'
import { Shoot } from '@/components/photoshoot/Shoot'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { Skeleton } from '@/components/ui/skeleton'
import { t, useEnglishNames } from '@/i18n'
import { activeSet, burstBlockers, markSeen } from '@/lib/photoshoot'
import { promptFamily } from '@/lib/shotPrompt'
import { COMFYUI_WORKFLOW_TEMPLATES } from '@/services/aiShared'
import { useOutfitWords } from '@/store/outfitWordsStore'
import { updatePhotoshoot, usePhotoshoot } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/photoshoot')({
  staticData: { title: '写真连拍' },
  component: PhotoshootPage,
})

function PhotoshootPage() {
  const { recipe, apiConfig, hydrated, activeTask, batch, jobs, isGenerating } = useStudio()
  const { state, loaded } = usePhotoshoot()
  const { start: startJobs, checking, error } = useStartJobs()
  const zoom = useImageZoom()
  const named = useEnglishNames()
  useOutfitWords()
  const [uploading, setUploading] = useState<string | null>(null)
  if (!hydrated || !loaded || !named) return <Skeleton className="h-[calc(100dvh-5rem)] rounded-2xl" />

  const set = activeSet(state)
  const shots = set ? state.shots.filter((shot) => shot.setId === set.id) : []
  const blockers = burstBlockers(recipe, apiConfig)
  // A photoshoot queue accepts more work; anything else must finish first.
  const queueOpen = !checking && uploading === null && (jobs.length > 0 ? batch?.status !== 'cancelling' : !batch && !activeTask && !isGenerating)
  const start: typeof startJobs = (kind, build) => {
    const family = promptFamily(apiConfig)
    const edited = set?.prompts?.[family]
    if (kind === 'shot' && edited) void recordPrompt(`burst:${family}`, edited)
    // A new round starts: earlier images are no longer the new ones.
    if (kind === 'shot' && !batch && set) void updatePhotoshoot((current) => markSeen(current, set.id))
    return startJobs(kind, build)
  }
  const { activeProvider, comfyuiParams, providers } = apiConfig
  const engine = activeProvider === 'comfyui'
    ? comfyuiParams.workflowPreset === 'custom' ? t('自定义工作流 (已导入 JSON)') : t(COMFYUI_WORKFLOW_TEMPLATES[comfyuiParams.workflowPreset].label)
    : providers[activeProvider].model
  return (
    <>
      <h1 className="sr-only">{t('写真连拍')}</h1>
      <Shoot sets={state.sets} set={set} shots={shots} blockers={blockers} engine={engine} canShoot={queueOpen && blockers.length === 0} checking={checking} start={start} startError={error} onZoom={zoom.open} onUploadingChange={setUploading} />
      {zoom.viewer}
    </>
  )
}
