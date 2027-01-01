// LoRA files change what an image model draws, for example its style or a piece of clothing. They are put between the
// model loader and everything that uses the model, right before a shot is sent to ComfyUI.
import { parseParameterWorkflow } from '@/lib/comfyWorkflowParameters'
import type { LoraChoice } from '@/types/gallery'

export const LORA_NODE = 'LoraLoaderModelOnly'
export const LORA_STRENGTH = { min: 0, max: 1.5, step: 0.05 } as const
/** They all pull at the same picture, so the first one leads and the others only add to it. */
export const startStrength = (loras: LoraChoice[]) => (activeLoras(loras).length ? 0.3 : 0.5)
/** Together above this, faces, hands and outfits soon drift. */
export const STRONG_TOGETHER = 1.2
export const strengthTogether = (loras: LoraChoice[]) => activeLoras(loras).reduce((sum, { strength }) => sum + strength, 0)

/** Loaders whose first output is the image model, with the input that names the file. */
const MODEL_LOADERS: Record<string, string> = { UNETLoader: 'unet_name', UnetLoaderGGUF: 'unet_name', CheckpointLoaderSimple: 'ckpt_name' }

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path
export const loraTitle = (path: string) => fileName(path).replace(/\.(?:safetensors|ckpt|pt|pth|bin|sft)$/i, '')

const loadersOf = (json: string) => Object.entries(parseParameterWorkflow(json) ?? {}).filter(([, node]) => Object.hasOwn(MODEL_LOADERS, node.class_type))

/** The model file of a workflow. A LoRA fits only the model it was made for, so every model has a list of its own. */
export function modelFile(json: string): string {
  const [[, loader] = []] = loadersOf(json)
  const file = loader?.inputs[MODEL_LOADERS[loader.class_type]]
  return typeof file === 'string' ? fileName(file) : ''
}

export const lorasFor = (json: string, saved?: Record<string, LoraChoice[]>): LoraChoice[] => saved?.[modelFile(json)] ?? []
export const activeLoras = (loras: LoraChoice[]) => loras.filter((lora) => lora.on !== false && lora.strength > 0)

/** The words that switch the LoRAs on, in front of the prompt. */
export function withLoraWords(prompt: string, loras: LoraChoice[]): string {
  const words = activeLoras(loras).map((lora) => lora.words?.trim().replace(/[.,;\s]+$/, '')).filter(Boolean)
  return words.length ? `${words.join(', ')}.\n${prompt}` : prompt
}

export function withLoras(json: string, loras: LoraChoice[]): string {
  const chosen = activeLoras(loras)
  const workflow = parseParameterWorkflow(json)
  const loaders = loadersOf(json).map(([id]) => id)
  if (!chosen.length || !workflow || !loaders.length) return json
  // An exported workflow that is imported again already has its LoRAs.
  const added = chosen.filter(({ file, strength }) => {
    const present = Object.values(workflow).filter((node) => node.class_type === LORA_NODE && fileName(String(node.inputs.lora_name)) === fileName(file))
    present.forEach((node) => { node.inputs.strength_model = strength })
    return !present.length
  })
  if (!added.length) return JSON.stringify(workflow, null, 2)
  let number = 0
  for (const loader of loaders) {
    const users = Object.values(workflow).flatMap((node) => Object.entries(node.inputs)
      .filter(([, value]) => Array.isArray(value) && String(value[0]) === loader && value[1] === 0).map(([input]) => ({ node, input })))
    let model: [string, number] = [loader, 0]
    for (const { file, strength } of added) {
      do number++; while (Object.hasOwn(workflow, `lora_${number}`))
      workflow[`lora_${number}`] = { class_type: LORA_NODE, inputs: { model, lora_name: file, strength_model: strength }, _meta: { title: `LoRA · ${loraTitle(file)}` } }
      model = [`lora_${number}`, 0]
    }
    for (const { node, input } of users) node.inputs[input] = model
  }
  return JSON.stringify(workflow, null, 2)
}
