import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { useFold } from '@/components/common/useFold'
import { useImageZoom } from '@/components/common/useImageZoom'
import { BurstBar, BurstPanel } from '@/components/photoshoot/BurstPanel'
import { LightPanel } from '@/components/photoshoot/LightPanel'
import { ModelPanel } from '@/components/photoshoot/ModelPanel'
import { PromptPanel } from '@/components/photoshoot/PromptPanel'
import { PoseSetPanel } from '@/components/photoshoot/PoseSetPanel'
import { ScenePanel } from '@/components/photoshoot/ScenePanel'
import { ShotGallery } from '@/components/photoshoot/ShotGallery'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { ModelSettings } from '@/components/studio/ModelSettings'
import { Skeleton } from '@/components/ui/skeleton'
import { t, useEnglishNames } from '@/i18n'
import { activeLoras, lorasFor } from '@/lib/loras'
import { activeSet, burstBlockers, groupTemplate, markSeen } from '@/lib/photoshoot'
import { promptFamily } from '@/lib/shotPrompt'
import { COMFYUI_WORKFLOW_TEMPLATES, PROVIDER_META } from '@/services/aiShared'
import { updatePhotoshoot, usePhotoshoot } from '@/store/photoshootStore'
import { useOutfitWords } from '@/store/outfitWordsStore'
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
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [follow, setFollow] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const gallery = useRef<HTMLDivElement>(null)
  const [panelVisible, setPanelVisible] = useState(true)
  const blockers = burstBlockers(recipe, apiConfig)
  // Closed settings must not hide what has to be changed there.
  const modelFold = useFold('photoshoot-model', blockers.some((item) => item.kind !== 'reference'))
  const ready = hydrated && loaded && named
  useEffect(() => {
    if (!ready || !panel.current) return
    const observer = new IntersectionObserver(([entry]) => setPanelVisible(entry.isIntersecting), { threshold: 0.6 })
    observer.observe(panel.current)
    return () => observer.disconnect()
  }, [ready])

  if (!ready) return <Skeleton className="h-[540px] rounded-[22px]" />

  const set = activeSet(state)
  const shots = set ? state.shots.filter((shot) => shot.setId === set.id) : []
  // A photoshoot queue accepts more work; anything else must finish first.
  const queueOpen = !checking && uploading === null && (jobs.length > 0 ? batch?.status !== 'cancelling' : !batch && !activeTask && !isGenerating)
  const canShoot = queueOpen && blockers.length === 0

  const start: typeof startJobs = (kind, build) => {
    const family = promptFamily(apiConfig)
    const edited = set?.prompts?.[family]
    if (kind === 'shot' && edited) void recordPrompt(`burst:${family}`, edited)
    // A new round starts: earlier images are no longer the new ones.
    if (kind === 'shot' && !batch && set) void updatePhotoshoot((current) => markSeen(current, set.id))
    return startJobs(kind, build)
  }
  const startBurst: typeof startJobs = async (kind, build) => {
    await start(kind, build)
    setFollow((count) => count + 1)
  }
  const { activeProvider, comfyuiParams, providers } = apiConfig
  const model = activeProvider === 'comfyui'
    ? comfyuiParams.workflowPreset === 'custom' ? t('自定义工作流 (已导入 JSON)') : t(COMFYUI_WORKFLOW_TEMPLATES[comfyuiParams.workflowPreset].label)
    : providers[activeProvider].model
  const loraCount = activeProvider === 'comfyui' ? activeLoras(lorasFor(comfyuiParams.workflowJson, comfyuiParams.loras)).length : 0
  const burst = { set, shots, blockers, start: startBurst, checking }

  return (
    <>
      <PageHeader title={t('写真连拍')} description={t('选好模特、服装和一组姿势，一次连拍整组。')} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-6">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <ModelPanel set={set} />
          {set && <><ScenePanel set={set} onZoom={zoom.open} /><LightPanel set={set} /></>}
          <PoseSetPanel sets={state.sets} set={set} shots={shots} canShoot={canShoot} start={start} onZoom={zoom.open} />
        </div>
        <div ref={panel} className="min-w-0 lg:sticky lg:top-16 lg:col-span-4 lg:row-span-2 lg:self-start">
          <BurstPanel {...burst} startError={error} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <div ref={gallery} className="scroll-mt-16 empty:hidden">
            {set && <ShotGallery set={set} shots={shots} canShoot={canShoot} start={start} follow={follow} />}
          </div>
          <ModelSettings title={t('模型与参数')} fold={{ ...modelFold, summary: `${t(PROVIDER_META[activeProvider].name)} · ${model}${loraCount ? ` · LoRA × ${loraCount}` : ''}` }} prompt={groupTemplate(recipe, apiConfig, set)} showAdvanced={showAdvanced} onAdvancedChange={setShowAdvanced} onPreview={zoom.open} onUploadingChange={setUploading} />
          <PromptPanel set={set} />
        </div>
      </div>
      {!panelVisible && <BurstBar {...burst} onShowShots={() => gallery.current?.scrollIntoView({ behavior: 'smooth' })} />}
      {zoom.viewer}
    </>
  )
}
