import { useRef, useState } from 'react'
import { t } from '@/i18n'
import { posePresets } from '@/lib/comfyPresets'
import { toast } from '@/lib/notifications'
import type { GenerationJob } from '@/lib/photoshoot'
import { COMFYUI_WORKFLOW_TEMPLATES, comfyPresetParams } from '@/services/aiShared'
import { knowOutfit } from '@/store/outfitWordsStore'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig } from '@/types/gallery'

/** 'shot' runs the workflow chosen in the studio; 'pose' (mannequins, depth maps) runs its own. */
export type StartJobs = (kind: 'shot' | 'pose', build: (config: ApiConfig) => GenerationJob[]) => Promise<void>

/**
 * Queue jobs, but ask ComfyUI first whether it can run them. Without this check every image of a burst fails
 * one by one when the models of the default workflow are not installed.
 */
export function useStartJobs() {
  const { recipe, apiConfig, updateComfyUiParams, enqueueJobs } = useStudio()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const busy = useRef(false)

  const enqueue = (config: ApiConfig, jobs: GenerationJob[]) => {
    const placed = jobs.flatMap((job) => (job.recipe.pose?.room ? [job.recipe.pose] : []))
    // All of them before the first image: ComfyUI then loads the 3D model once instead of once per shot.
    if (placed.length > 1) void import('@/services/comfyBody').then(({ prepareRoomPoses }) => prepareRoomPoses(config, placed))
    enqueueJobs(jobs)
  }

  const start: StartJobs = async (kind, build) => {
    if (busy.current) return
    setError('')
    const params = apiConfig.comfyuiParams
    // An imported or adjusted workflow is the user's own choice; the generator checks it before it submits.
    const ownWorkflow = params.workflowPreset === 'custom' || Object.keys(params.parameterOverrides?.values ?? {}).length > 0
    if (apiConfig.activeProvider !== 'comfyui') {
      enqueue(apiConfig, build(apiConfig))
      return
    }
    busy.current = true
    setChecking(true)
    try {
      if (kind === 'shot' && ownWorkflow) {
        await knowOutfit(apiConfig, recipe)
        enqueue(apiConfig, build(apiConfig))
        return
      }
      const { installedComfyPreset } = await import('@/services/aiGenerator')
      const preset = await installedComfyPreset(apiConfig, kind === 'pose' ? posePresets(params.workflowPreset) : undefined)
      if (preset === params.workflowPreset) {
        if (kind === 'shot') await knowOutfit(apiConfig, recipe)
        enqueue(apiConfig, build(apiConfig))
        return
      }
      const patch = { ...comfyPresetParams(preset), parameterOverrides: undefined }
      if (kind === 'shot') {
        updateComfyUiParams(patch)
        toast.info(t('原工作流的模型未安装，已改用：{label}', { label: t(COMFYUI_WORKFLOW_TEMPLATES[preset].label) }))
      }
      const changed = { ...apiConfig, comfyuiParams: { ...params, ...patch } }
      if (kind === 'shot') await knowOutfit(changed, recipe)
      enqueue(changed, build(changed))
    } catch (cause) {
      const reason = (cause as { kind?: string }).kind
      const title = reason === 'offline'
        ? t('连不上 ComfyUI。它在另一台电脑时，请用 COMFYUI_URL=http://<电脑地址>:8188 npm run dev 启动本站，并把地址设为 /comfy。')
        : reason === 'models' ? t('这台 ComfyUI 缺少内置工作流所需的模型。请安装其中一套，或在合成台导入自己的工作流。') : ''
      const detail = cause instanceof Error ? cause.message : t('检测失败')
      setError([title, detail].filter(Boolean).join('\n\n'))
      toast.error(title || (reason === 'asleep' ? detail : t('检测失败')))
    } finally {
      busy.current = false
      setChecking(false)
    }
  }

  return { start, checking, error }
}
