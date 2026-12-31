// Descriptions of uploaded pictures, written by Qwen3-VL on ComfyUI. They fill the same fields a person can fill.
import { descriptionParts } from '@/lib/poseDescription'
import type { SourcePhoto } from '@/lib/photoshoot'

/** 'outfit' is a photo of a person, 'worn' the outfit picture that dresses the model. */
export type DescribeKind = 'pose' | 'outfit' | 'worn' | 'scene'

export const DESCRIBE_LOADER = { node: 'CLIPLoader', input: 'clip_name', file: 'qwen3vl_4b_fp8_scaled.safetensors' } as const
export const DESCRIBE_NODE = 'TextGenerateV2'

/** Length of the fields. */
export const DESCRIPTION_LIMIT: Record<DescribeKind, number> = { pose: 300, outfit: 400, worn: 400, scene: 300 }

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
  outfit: `List what the person in this picture wears, for a tailor who sews it again.
Answer with one line of 5 to 10 short phrases separated by commas, nothing else. Start with the largest garment and its cut, color and material, then the other garments, then decorations with their color and place, then what covers the legs and feet if they are in the picture.
Name every item only once. Do not guess what is hidden or outside the picture and do not list what is missing. Write bare legs or barefoot only when you see bare skin there; sheer stockings and tights are not bare.
No body, hair, pose or place.`,
  worn: `List the clothes in this picture, for a tailor who sews them again. They hang on an invisible mannequin: pale, gray or see-through areas inside or between the clothes are not clothing and must not be listed.
Answer with one line of 3 to 8 short phrases separated by commas, nothing else. Give every item its color, material, cut and length, for example: white cropped lace camisole, open sheer blue blouse with long puff sleeves, ankle-length pleated red wool skirt, black ankle boots.
For a skirt, dress or coat look where the hem ends on the leg: mini, knee-length, mid-calf or ankle-length.
Only where you see bare skin, say which part of the body a garment leaves open, for example: with bare shoulders. Start with the garment next to the skin, then the layers over it, then what covers the legs, then the shoes, then jewelry, hats and belts.
Leave out bags and everything that is held in a hand. Name every item only once. Do not guess what is hidden and do not list what is missing. No body, pose, place or background.`,
  scene: `Describe this place for a photographer, as if nobody was there.
Answer with one line of 4 to 8 short phrases separated by commas, nothing else. First phrase: what kind of place it is, in 2 to 4 words. Then walls, floor, windows, large furniture with its position, and the light.
Leave out people and loose things: lamps on stands, cables, bags, cups, signs. Do not list what is missing. No mood, no camera words.`,
}

export type DescribeLanguage = 'zh' | 'en'
/** Its Thai is poor, and the image models read English well. */
export const describeLanguage = (lang: string): DescribeLanguage => (lang === 'zh' ? 'zh' : 'en')

/** Busy pictures make the model repeat itself without end. A pose needs repeated words: one leg, the other leg. */
const STEADY = { sampling_mode: 'off' }
const VARIED = {
  sampling_mode: 'on', 'sampling_mode.temperature': 0.2, 'sampling_mode.top_k': 20, 'sampling_mode.top_p': 0.9, 'sampling_mode.min_p': 0.05,
  'sampling_mode.repetition_penalty': 1.1, 'sampling_mode.presence_penalty': 0, 'sampling_mode.seed': 1,
}

export const FACE_QUESTION = 'Give the bounding box of the face (from hairline to chin) of the main person as JSON: {"bbox_2d": [x1, y1, x2, y2]}. Only the JSON. If there is no face, answer none.'
const CUT_QUESTION = 'Where are the feet of the main person: inside this picture, or outside it? Answer only inside or outside.'

/** The model only sees the eyes well enough on an enlarged face, and mixes up left and right when it is asked for the side. */
const LOOK_QUESTION = 'Is this person looking straight into the camera? Answer only yes or no.'

const askWorkflow = (image: string, questions: Record<string, string>) => {
  const { answer, words, ...rest } = describeWorkflow(image, 'pose', 'en')
  return {
    ...rest,
    ...Object.fromEntries(Object.entries(questions).flatMap(([name, prompt]) => [
      [`ask-${name}`, { ...answer, inputs: { ...answer.inputs, max_length: 60, prompt } }],
      [name, { ...words, inputs: { source: [`ask-${name}`, 0] } }],
    ])),
  }
}
/** Does the photo end above the feet, and where is the face? */
export const posePhotoWorkflow = (image: string) => askWorkflow(image, { feet: CUT_QUESTION, face: FACE_QUESTION })
export const lookWorkflow = (face: string) => askWorkflow(face, { look: LOOK_QUESTION })

export const describeWorkflow = (image: string, kind: DescribeKind, language: DescribeLanguage) => ({
  model: { class_type: DESCRIBE_LOADER.node, inputs: { clip_name: DESCRIBE_LOADER.file, type: 'stable_diffusion', device: 'default' } },
  image: { class_type: 'LoadImage', inputs: { image } },
  small: { class_type: 'ImageScaleToTotalPixels', inputs: { image: ['image', 0], upscale_method: 'lanczos', megapixels: 0.6, resolution_steps: 1 } },
  answer: {
    class_type: DESCRIBE_NODE,
    inputs: {
      clip: ['model', 0], 'images.image1': ['small', 0], max_length: 200, thinking: false, ...(kind === 'pose' ? STEADY : VARIED),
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
  const kept: Set<string>[] = []
  for (const part of new Set(parts)) {
    // "white gloves" after "long white gloves with lace" says nothing new.
    const words = new Set(part.toLowerCase().split(/[\s-]+/))
    if (kind !== 'pose' && kept.some((known) => [...words].every((word) => known.has(word)))) continue
    const longer = line ? `${line}${separator}${part}` : part
    if (longer.length > DESCRIPTION_LIMIT[kind]) break
    line = longer
    kept.push(words)
  }
  return line
}

/** Fills the description, unless somebody changed it while the model was looking. */
export const withDescription = <T extends SourcePhoto>(photo: T, words: string, before: string | undefined): T =>
  ((photo.hint ?? '') === (before ?? '') ? { ...photo, hint: words } : photo)
