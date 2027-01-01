import { ENCODER_NODE, GGUF_ENCODER_NODE } from '@/lib/textEncoder'
import { comfyFetch } from '@/services/aiGenerator'

export interface EncoderFiles {
  files: string[]
  /** The add-on that reads GGUF files is installed. */
  gguf: boolean
}

async function options(baseUrl: string, apiKey: string, node: string): Promise<string[] | null> {
  const res = await comfyFetch(baseUrl, `/object_info/${node}`, {}, apiKey, 8000)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const spec = (await res.json())?.[node]?.input?.required?.clip_name
  const files: unknown = Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options
  return Array.isArray(files) ? files.map(String) : null
}

/** The text encoders ComfyUI has now. */
export async function listEncoders(baseUrl: string, apiKey: string): Promise<EncoderFiles> {
  const [plain, gguf] = await Promise.all([options(baseUrl, apiKey, ENCODER_NODE), options(baseUrl, apiKey, GGUF_ENCODER_NODE)])
  return { files: [...new Set([...plain ?? [], ...gguf ?? []])].sort(), gguf: Boolean(gguf) }
}
