// Which built-in ComfyUI workflows can stand in for each other when the models of the chosen one are not installed.
import type { ComfyPresetId } from '@/services/aiShared'
import type { ComfyUiParams } from '@/types/gallery'

const FAMILIES = ['qwen2509', 'flux2klein', 'qwen21'] as const

/** The current workflow first, then the ones that take the same reference images. */
export function candidatePresets(current: ComfyUiParams['workflowPreset']): ComfyPresetId[] {
  const shape = current.endsWith('_2img') ? '2img' : '3img'
  const all = FAMILIES.map((family) => `${family}_${shape}` as const)
  return current === 'custom' ? all : [current, ...all.filter((preset) => preset !== current)]
}

/** Mannequins and depth maps have prompts for these two families only. */
export function posePresets(current: ComfyUiParams['workflowPreset']): ('qwen2509_2img' | 'flux2klein_2img')[] {
  return current.startsWith('flux2klein') ? ['flux2klein_2img', 'qwen2509_2img'] : ['qwen2509_2img', 'flux2klein_2img']
}
