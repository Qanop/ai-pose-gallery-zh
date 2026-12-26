// Descriptions of uploaded pictures, written by Qwen3-VL on ComfyUI. They fill the same fields a person can fill.
import { descriptionParts } from '@/lib/poseDescription'
import type { SourcePhoto } from '@/lib/photoshoot'

export type DescribeKind = 'pose' | 'outfit' | 'scene'

export const DESCRIBE_LOADER = { node: 'CLIPLoader', input: 'clip_name', file: 'qwen3vl_4b_fp8_scaled.safetensors' } as const
export const DESCRIBE_NODE = 'TextGenerateV2'

/** Length of the fields. */
export const DESCRIPTION_LIMIT: Record<DescribeKind, number> = { pose: 300, outfit: 400, scene: 300 }

// The model is small. Example lines work better than a list to choose from, which it follows even when nothing fits.
const QUESTIONS: Record<DescribeKind, string> = {
  pose: `Describe the body pose of the person in this picture in one line of 4 to 6 short phrases separated by commas, nothing else.
First how the body is supported, then each leg, then each hand and what it touches, then the head.
Look carefully: which parts touch the ground? Is the belly, the back, the hips, the knees or only the feet on the ground? Is each knee straight, bent, raised or on the ground?
The style of the answer, from other pictures:
Standing with the weight on one leg, the other knee slightly bent, one hand on the hip, the other arm hanging down, head turned to the side
Lying on the back, both knees raised, feet on the ground, arms stretched above the head, looking up
Never use the words left and right: say one leg and the other leg, one hand and the other hand.
Only what is visible. No clothes, no hair, no place, no mood.`,
  outfit: `List what the person in this picture wears, for a tailor.
Answer with one line of short phrases separated by commas, nothing else: every garment from top to bottom with color and material, then socks, shoes and accessories.
Write barefoot when there are no shoes and bare legs when the legs are bare. Do not guess what is hidden and do not list what is missing. No body, hair, pose or place.`,
  scene: `Describe this place for a photographer, as if nobody was there.
Answer with one line of 4 to 8 short phrases separated by commas, nothing else. First phrase: what kind of place it is, in 2 to 4 words. Then walls, floor, windows, large furniture with its position, and the light.
Leave out people and loose things: lamps on stands, cables, bags, cups, signs. Do not list what is missing. No mood, no camera words.`,
}

export type DescribeLanguage = 'zh' | 'en'
/** Its Thai is poor, and the image models read English well. */
export const describeLanguage = (lang: string): DescribeLanguage => (lang === 'zh' ? 'zh' : 'en')

export const describeWorkflow = (image: string, kind: DescribeKind, language: DescribeLanguage) => ({
  model: { class_type: DESCRIBE_LOADER.node, inputs: { clip_name: DESCRIBE_LOADER.file, type: 'stable_diffusion', device: 'default' } },
  image: { class_type: 'LoadImage', inputs: { image } },
  small: { class_type: 'ImageScaleToTotalPixels', inputs: { image: ['image', 0], upscale_method: 'lanczos', megapixels: 0.6, resolution_steps: 1 } },
  answer: {
    class_type: DESCRIBE_NODE,
    inputs: {
      clip: ['model', 0], 'images.image1': ['small', 0], max_length: 200, sampling_mode: 'off', thinking: false,
      prompt: `${QUESTIONS[kind]}\n${language === 'zh' ? '整行只用简体中文回答。' : 'Answer in English only.'}`,
    },
  },
  words: { class_type: 'PreviewAny', inputs: { source: ['answer', 0] } },
})

const MISSING = /^(?:no|without|无|没有)(?=[\s\u4e00-\u9fff])/i

/** One line that fits the field: no quotes, no repeats, nothing about what is absent, never cut inside a phrase. */
export function cleanDescription(answer: string, kind: DescribeKind, separator: string): string {
  const parts = descriptionParts(answer.replace(/[\r\n]+/g, ',').replace(/["“”*]/g, ''))
    .map((part) => part.replace(/[.。;；]+$/, '').trim())
    .filter((part) => part && !MISSING.test(part))
  let line = ''
  for (const part of new Set(parts)) {
    const longer = line ? `${line}${separator}${part}` : part
    if (longer.length > DESCRIPTION_LIMIT[kind]) break
    line = longer
  }
  return line
}

/** Fills the description, unless somebody changed it while the model was looking. */
export const withDescription = <T extends SourcePhoto>(photo: T, words: string, before: string | undefined): T =>
  ((photo.hint ?? '') === (before ?? '') ? { ...photo, hint: words } : photo)
