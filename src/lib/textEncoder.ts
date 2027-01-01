// The text encoder reads the prompt for the image model. Another file of the same family can take its place; GGUF files
// need the loader of the ComfyUI-GGUF add-on.
import { parseParameterWorkflow } from '@/lib/comfyWorkflowParameters'
import { fileName, modelFile } from '@/lib/loras'

export const ENCODER_NODE = 'CLIPLoader'
export const GGUF_ENCODER_NODE = 'CLIPLoaderGGUF'

export const isGguf = (file: string) => /\.gguf$/i.test(file)
export const encoderTitle = (file: string) => fileName(file).replace(/\.(?:safetensors|gguf|sft)$/i, '')

const loadersOf = (json: string) => Object.values(parseParameterWorkflow(json) ?? {}).filter((node) => node.class_type === ENCODER_NODE || node.class_type === GGUF_ENCODER_NODE)

/** The encoder a workflow comes with. Empty when it loads none, or several. */
export function encoderFile(json: string): string {
  const files = new Set(loadersOf(json).map((node) => String(node.inputs.clip_name ?? '')))
  return files.size === 1 ? [...files][0] : ''
}

/** The encoder that was chosen for the model of this workflow. */
export const encoderFor = (json: string, saved?: Record<string, string>): string => saved?.[modelFile(json)] ?? ''

export function withEncoder(json: string, file: string): string {
  const own = encoderFile(json)
  if (!file || !own || fileName(own) === fileName(file)) return json
  const workflow = parseParameterWorkflow(json)
  if (!workflow) return json
  for (const node of Object.values(workflow)) {
    if (node.class_type !== ENCODER_NODE && node.class_type !== GGUF_ENCODER_NODE) continue
    node.class_type = isGguf(file) ? GGUF_ENCODER_NODE : ENCODER_NODE
    node.inputs.clip_name = file
    // The GGUF loader has no choice of device.
    if (isGguf(file)) delete node.inputs.device
  }
  return JSON.stringify(workflow, null, 2)
}

/** "qwen_3_4b_fp4_flux2" and "qwen3-4b-abl-q4_0" are both Qwen3 4B. A vision file ("qwen3vl") is another family. */
export function encoderFamily(file: string): string {
  const parts = /(qwen|gemma|llama|mistral)[-_. ]?(\d+(?:\.\d+)?)[-_. ]?(vl)?[-_. ]?(\d+)b(?![a-z\d])/i.exec(fileName(file))
  return parts ? parts.slice(1).filter(Boolean).join('-').toLowerCase() : ''
}

/** Files that can take the place of the workflow's own encoder. Everything when its name says nothing. */
export function encodersFor(own: string, files: string[]): string[] {
  const family = encoderFamily(own)
  return family ? files.filter((file) => encoderFamily(file) === family) : files
}
