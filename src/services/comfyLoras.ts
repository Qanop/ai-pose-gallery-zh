import { LORA_NODE } from '@/lib/loras'
import { comfyFetch } from '@/services/aiGenerator'
import type { ApiConfig } from '@/types/gallery'

/** The LoRA files ComfyUI has now; it looks into its folder again on every request. */
export async function listLoras(config: ApiConfig): Promise<string[]> {
  const { baseUrl, apiKey } = config.providers.comfyui
  const res = await comfyFetch(baseUrl, `/object_info/${LORA_NODE}`, {}, apiKey, 8000)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const spec = (await res.json())?.[LORA_NODE]?.input?.required?.lora_name
  const files: unknown = Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options
  return Array.isArray(files) ? files.map(String) : []
}

export interface LoraFacts { madeFor: string; words: string }

/** What the trainer wrote into the file. Many files say nothing. */
export function loraFacts(metadata: unknown): LoraFacts {
  const data = metadata && typeof metadata === 'object' ? metadata as Record<string, unknown> : {}
  const text = (key: string) => (typeof data[key] === 'string' ? data[key].trim() : '')
  let words = text('modelspec.trigger_phrase')
  if (!words) {
    // A single tag is the trigger word; a long list only describes the training pictures.
    try {
      const tags = Object.values(JSON.parse(text('ss_tag_frequency')) as Record<string, object>).flatMap((group) => Object.keys(group))
      if (tags.length === 1) words = tags[0].trim()
    } catch { /* Not written by this trainer. */ }
  }
  return { madeFor: text('modelspec.architecture') || text('ss_base_model_version'), words }
}

export async function readLoraFacts(config: ApiConfig, file: string): Promise<LoraFacts> {
  const { baseUrl, apiKey } = config.providers.comfyui
  try {
    const res = await comfyFetch(baseUrl, `/view_metadata/loras?${new URLSearchParams({ filename: file })}`, {}, apiKey, 8000)
    return loraFacts(res.ok ? await res.json() : null)
  } catch { return loraFacts(null) }
}
