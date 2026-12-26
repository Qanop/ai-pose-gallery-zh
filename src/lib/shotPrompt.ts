// The prompt of a photoshoot: one editable template per group, filled in for every pose.
import { englishCostumeName, englishPoseName, englishTerm } from '@/i18n'
import { framedText, type Framing, shotAs, withoutShoes } from '@/lib/framing'
import { workflowIdentity } from '@/lib/comfyWorkflowParameters'
import { buildRecipePrompt, effectiveRecipe, PHOTO_STYLES } from '@/services/aiShared'
import type { ApiConfig, PoseItem, RecipeState } from '@/types/gallery'

/** FLUX.2 gets the images in another order than the other services, so an edited prompt fits only one of them. */
export type PromptFamily = 'flux' | 'default'

export const POSE_SLOT = '{pose}'
export const SCENE_SLOT = '{scene}'
export const LIGHT_SLOT = '{light}'

export const promptFamily = (config: ApiConfig): PromptFamily =>
  config.activeProvider === 'comfyui' && config.comfyuiParams.workflowPreset.startsWith('flux2klein') ? 'flux' : 'default'

/** Splits a FLUX.2 prompt into two steps: first the person in the pose, then the clothes. */
export const STEP_LINE = '---'

export function promptSteps(prompt: string): [string, string | undefined] {
  const lines = prompt.split('\n')
  const at = lines.findIndex((line) => line.trim() === STEP_LINE)
  if (at < 0) return [prompt, undefined]
  const [first, second] = [lines.slice(0, at), lines.slice(at + 1).filter((line) => line.trim() !== STEP_LINE)].map((part) => part.join('\n').trim())
  return first && second ? [first, second] : [first || second, undefined]
}

/** FLUX.2 reads English best; Chinese names of poses and clothes make it guess. */
const FLUX_STYLES: Record<string, string> = {
  realistic: 'commercial portrait photography, 85 mm lens, soft natural light, real skin texture and fabric detail.',
  fashion: 'Japanese and Korean fashion magazine editorial, clean minimal studio, refined colors, focus on the cut of the clothes.',
  film: '35 mm film photo, light grain, soft warm vintage tones, natural light.',
  semi_real: '2.5D semi-realistic game character art, painterly light, fine facial features, rich fabric and metal.',
  anime: 'polished Japanese anime illustration, delicate cel shading, clean transparent colors.',
  cel_anime: 'animated film still, clear saturated light, soft volumetric light, clean anime colors.',
  manga: 'black and white Japanese manga page art, precise ink lines, fine screentone shading.',
  render3d: 'next-generation 3D character render, subsurface skin, cinematic lighting.',
  chibi_box: 'high quality painted PVC figure, soft studio light box, shallow depth of field.',
  cyberpunk: 'cyberpunk, rainy neon night, cool and warm rim light, cinematic mood.',
  concept_sheet: 'full-body character concept art, pure white background, even light, clear outfit details.',
}

/** With a light of its own, the picture must not get a second one from the style. */
const withoutLight = (style: string) => `${style.replace(/\.$/, '').split(', ').filter((part) => !/\blight(?:ing| box)?$/.test(part)).join(', ')}.`

// Naming a chair or a box, even to forbid it, puts one in the picture.
const SUPPORT_RULE = 'The body touches the floor directly, with soft contact shadows. The floor is one continuous, flat and empty surface.'
const PLACE_RULE = 'The body touches the ground directly, with soft contact shadows. The ground is the one of the place, with the same material and structure.'
const LEGS_RULE = 'Both legs look the same: the same legwear and the same shoe on each foot. Coats and skirts hang over the body and never wrap around one leg.'

/** Two steps need an outfit image of their own; without one the clothes come from the portrait. */
export function canSplitSteps(recipe: RecipeState, config: ApiConfig): boolean {
  return promptFamily(config) === 'flux' && Boolean(effectiveRecipe(recipe).costume) && config.comfyuiParams.costumeNodeId !== 'none'
}

/** Drawn figures and character cards have proportions of their own. */
export const canBeAdult = (config: ApiConfig) => promptFamily(config) === 'flux' && config.stylePreset !== 'chibi_box'

export type ModelAge = 'young' | 'old'

/** Library portraits say nothing about age. Character cards have one of their own, and an own photo keeps the age it shows. */
export function canSetAge(recipe: RecipeState): boolean {
  const { portrait } = effectiveRecipe(recipe)
  return Boolean(portrait) && portrait?.source !== 'upload'
}

/** Without these words some faces come out 10 years older. FLUX.2 also adds years: 60 looks like 75, so the old model is 50. Both steps need them, because the second one draws the face again. */
const AGE_WORDS: Record<ModelAge, { flux: string; keep: string; default: string }> = {
  young: {
    flux: 'The person is a young adult in their early twenties with smooth, even skin.',
    keep: 'The person is a young adult in their early twenties and keeps the same face and smooth skin.',
    default: '人物年龄：20 岁出头的成年人，皮肤光滑，五官与人像参考一致。',
  },
  old: {
    flux: 'The person is about 50 years old, with the same facial features as in image 2, fine lines around the eyes and mouth and a few gray strands in the hair.',
    keep: 'The person is about 50 years old and keeps the same face, fine lines and gray strands.',
    default: '人物年龄：50 岁左右，眼角与嘴角有细纹，发间有少量灰白发丝，五官与人像参考一致。',
  },
}

interface ShotOptions {
  /** FLUX.2 only: 2 poses the person first and dresses them after that. */
  steps?: 1 | 2
  /** FLUX.2 only: adult proportions instead of those of the mannequin. */
  adult?: boolean
  /** A scene picture comes with the other references. */
  place?: boolean
  /** Used only where canSetAge allows it. */
  age?: ModelAge
  framing?: Framing
  /** The group has a light setup. */
  light?: boolean
}

export const pictureOf = (config: ApiConfig) => (PHOTO_STYLES.has(config.stylePreset) ? 'realistic photo' : 'picture')

const LIGHT_LINES: Record<PromptFamily, string> = {
  flux: `Light: ${LIGHT_SLOT}.`,
  default: `布光：${LIGHT_SLOT}。人物与场景都以此布光为准。`,
}

/** An edited prompt from before the light was chosen gets its line too, next to the scene. */
export function withLightLine(template: string, family: PromptFamily): string {
  if (template.includes(LIGHT_SLOT)) return template
  const lines = template.split('\n')
  const scene = lines.findIndex((line) => line.includes(SCENE_SLOT)), step = lines.findIndex((line) => line.trim() === STEP_LINE)
  lines.splice(scene >= 0 ? scene + 1 : step >= 0 ? step : lines.length, 0, LIGHT_LINES[family])
  return lines.join('\n')
}

function fluxTemplate(recipe: RecipeState, config: ApiConfig, { steps = 2, adult = true, place = false, age = 'young', framing, light = false }: ShotOptions): string {
  const active = effectiveRecipe(recipe)
  const hair = active.portrait && active.portrait.source !== 'upload' && active.portrait.发型名称 !== '标准基础款' ? ` (${englishTerm(active.portrait.标题)})` : ''
  const outfit = active.costume && config.comfyuiParams.costumeNodeId !== 'none' ? active.costume : null
  const allWords = outfit ? (outfit.source === 'upload' ? outfit.关键词 : englishCostumeName(outfit)) : ''
  const outfitWords = framing ? withoutShoes(allWords) : allWords
  const outfitName = outfitWords ? ` (${outfitWords})` : ''
  const picture = pictureOf(config)
  const look = FLUX_STYLES[config.stylePreset]
  const style = look ? `Style: ${light ? withoutLight(look) : look}` : ''
  const person = active.character
    ? 'Image 2 is a character sheet that shows the same person several times. Keep the face, hairstyle, hair color and body proportions. Do not copy its layout, labels or panels.'
    : `The person has the face, hairstyle${hair} and hair color of image 2.`
  const aged = canSetAge(recipe) ? AGE_WORDS[age] : undefined
  const upper = Boolean(framing) && shotAs(framing!) === 'waist'
  const limbs = upper ? 'Exactly two arms.' : 'Exactly two arms and two legs.'
  const body = [
    `Turn the mannequin in image 1 into the person from image 2, as one finished ${picture}.`,
    framing
      ? 'Trace the pose of image 1 exactly: everything stays in the same place and keeps its size, same camera angle and framing. Everything that image 1 cuts off stays outside the picture.'
      : 'Trace the pose of image 1 exactly: head, shoulders, elbows, hands, knees and feet stay in the same places, same camera angle and framing.',
    `The pose: ${POSE_SLOT}.`,
    upper ? '' : place ? PLACE_RULE : SUPPORT_RULE,
    person,
    aged?.flux ?? '',
    adult && canBeAdult(config) && !active.character ? `The body is that of an adult fashion model, 170 cm tall: small head, long neck, wide shoulders${upper ? '' : ', long legs'}.` : '',
  ]
  const scene = [`Scene: ${SCENE_SLOT}. The whole series has the same place, light and colors.`, ...(light ? [LIGHT_LINES.flux] : [])].join('\n')
  if (steps === 2 && canSplitSteps(recipe, config)) {
    return [
      ...body,
      `The person wears a plain tight light gray long-sleeved top${framing ? ' and plain light gray leggings' : ', plain light gray leggings and plain white socks'}.`,
      `${limbs} No mannequin, line art or joints in the result.`,
      style,
      scene,
      'No text, logo or watermark.',
      STEP_LINE,
      // An outfit picture shows standing clothes. Unless this step names the pose again, a sitting person gets up.
      'Change only the clothes of the person in image 1. The person keeps the pose of image 1.',
      `The pose stays: ${POSE_SLOT}.`,
      `New clothes: the outfit of image 2${outfitName}. ${framing ? 'Every garment and all accessories' : 'Every garment, the legwear, the shoes and the accessories'} are exactly as in image 2, same colors and fabrics; nothing else is added. All gray clothes${framing ? '' : ' and the socks'} are replaced.`,
      'The clothes bend and fold with the body. Image 2 shows only the clothes, not the pose.',
      framing ? 'The picture keeps its lower edge: what image 1 cuts off stays outside.' : LEGS_RULE,
      framing
        ? 'The body stays in the same place and keeps its size, same camera, framing, light and background.'
        : `Head, face, hair, arms, hands, knees and feet stay in the same places, same camera, light and background. ${place ? 'The place of image 1 with its ground and all objects stays the same; clothes that reach the ground lie flat on it.' : 'The floor under and around the person stays flat and empty; clothes that reach the floor lie flat on it.'}`,
      aged?.keep ?? '',
      `One finished ${picture}. No text, logo or watermark.`,
    ].filter(Boolean).join('\n')
  }
  return [
    ...body,
    outfit
      ? `The person wears the complete outfit of image 3${outfitName}: every garment${framing ? '' : ', the shoes'} and all accessories exactly as shown, same colors, sleeve lengths and fabrics. Image 3 shows only what to wear, not how to stand; the clothes follow the pose of image 1.`
      : 'The person wears the same clothes, shoes and accessories as in image 2.',
    framing ? '' : LEGS_RULE,
    `${limbs} No mannequin, line art or joints in the result.`,
    style,
    'This is one picture of a series: the person, hair, makeup and outfit stay the same, only the pose and the camera angle change.',
    scene,
    'No text, logo or watermark.',
  ].filter(Boolean).join('\n')
}

export function shotPromptTemplate(recipe: RecipeState, config: ApiConfig, options: ShotOptions = {}): string {
  if (promptFamily(config) === 'flux') return fluxTemplate(recipe, config, options)
  const workflowImages = config.activeProvider === 'comfyui' && recipe.workflowImagesIdentity === workflowIdentity(config.comfyuiParams.workflowJson)
    ? Object.values(recipe.workflowImages || {}) : []
  const pose: PoseItem = { id: 'template', 体系: '', 姿势编号: '', 分类: '', 姿势名称: POSE_SLOT, 角度: '', 缩略图: '', 原图: '', 检索: '' }
  return [
    buildRecipePrompt({ ...recipe, pose }, config.stylePreset, workflowImages),
    ...(canSetAge(recipe) ? [AGE_WORDS[options.age ?? 'young'].default] : []),
    '同组写真：本图是同一组写真中的一张。整组的人物身份、发型、妆容、服装与配饰必须完全一致，只改变姿势与镜头角度。',
    `拍摄场景：${SCENE_SLOT}。整组使用同一场景、光线与色调。`,
    ...(options.light ? [LIGHT_LINES.default] : []),
  ].join('\n')
}

/** Names like "One knee up, hand in hair" leave out what the body rests on; without it the model adds something to sit on. */
const BODY_POSITIONS: Record<string, string> = {
  站姿: 'standing', 坐姿: 'sitting flat on the floor', '侧坐・女孩坐': 'sitting flat on the floor', 蹲姿: 'squatting', 跪立: 'kneeling on the floor',
  '跪立・四肢着地': 'kneeling on the floor', 趴卧: 'lying on the floor', 坐位: 'sitting flat on the floor', 面对面坐位: 'sitting flat on the floor',
  坐位贴身: 'sitting flat on the floor', 背向坐位: 'sitting flat on the floor', 侧卧位: 'lying on the side', 立位: 'standing', 立位贴身: 'standing',
}

const viewWords = (angle: string) => {
  const words = englishTerm(angle).toLowerCase()
  return words.endsWith('view') ? words : `${words} view`
}

export function poseText(pose: PoseItem, family: PromptFamily = 'default'): string {
  if (pose.source === 'custom' || pose.姿势说明?.trim()) {
    const angle = pose.source === 'custom' && pose.角度 ? (family === 'flux' ? viewWords(pose.角度) : pose.角度) : ''
    return [pose.姿势说明?.trim(), angle].filter(Boolean).join(family === 'flux' ? ', ' : '，')
  }
  if (family === 'default') return [pose.姿势名称, pose.角度].filter(Boolean).join('，')
  return [BODY_POSITIONS[pose.分类], englishPoseName(pose), pose.角度 && viewWords(pose.角度)].filter(Boolean).join(', ')
}

/** A line whose slot stays empty is left out, so nothing in the prompt points at missing information. */
export function fillSlots(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (text, [slot, value]) => value.trim()
      ? text.replaceAll(slot, () => value.trim())
      : text.replaceAll(`（${slot}）`, '').split('\n').filter((line) => !line.includes(slot)).join('\n'),
    template,
  )
}

/** What a scene description says about its light, when the shot gets another one. */
export const withoutLightWords = (words: string) =>
  words.split(/\s*[,，、]\s*/)
    .filter((part) => !/light(?:ing)?\b|sunshine|光线|灯光|阳光|日光|自然光|光照/i.test(part))
    .map((part) => part.replace(/\b(?:bright|sunny|sunlit|airy|dark|dim)\s+|明亮的?|昏暗的?/gi, '').trim())
    .filter(Boolean).join(/[\u4e00-\u9fff]/.test(words) ? '，' : ', ')

/** A closer shot shows little of the room. Furniture and windows that are only named there appear next to the person. */
const OBJECTS = /window|chair|sofa|couch|table|stool|bench|\bbed\b|窗|椅|沙发|桌|凳|床/i
export const withoutObjects = (words: string) => words.split(/\s*[,，、]\s*/).filter((part) => part && !OBJECTS.test(part)).join(/[\u4e00-\u9fff]/.test(words) ? '，' : ', ')

/** Services that take a scene picture next to the person, outfit and pose. The others get only its description. */
export const takesScenePicture = (config: ApiConfig) => promptFamily(config) === 'flux' || ['gemini', 'gpt', 'qwen', 'doubao'].includes(config.activeProvider)

/** Goes into the scene slot, so an edited prompt uses the picture too. `number` is its place among the FLUX.2 images. */
export function scenePictureText(family: PromptFamily, number: number, words: string, light = false): string {
  if (family === 'default') return `人物身处最后一张参考图所示的地点，建筑、地面、陈设、材质与颜色保持一致${light ? '，但不沿用该地点原有的光线' : '，该地点的光线自然照在人物身上'}；最后一张参考图只提供场景，其中的人物不出现${words && `。场景说明：${words}`}`
  return `the place of image ${number} surrounds the person, with the same walls, ground, objects${light ? ' and materials' : ', materials and colors'}${words && ` (${words})`}. ${light ? 'Only the light of that place is new.' : 'The light of that place falls on the person.'} The camera is at the same height as in image 1, so only a part of the place is visible, slightly out of focus behind the person`
}

/** The mannequin already stands in the scene, so there is no picture of the scene besides it. */
export const roomText = (words: string, light = false) =>
  `the place around the mannequin in image 1${light ? '' : ' stays exactly as it is'}${words && ` (${words})`}: same walls, ground, objects, materials${light ? '' : ', colors'} and camera, everything in the same position and size. The mannequin already has the right size for this place, so the person is not bigger. ${light ? 'Only the light of the place is new' : 'The light of the place falls on the person, with a soft shadow on the ground'}`

export function fillShotPrompt(template: string, pose: PoseItem, scene: string, family: PromptFamily, light = ''): string {
  const place = scene.trim() || (family === 'flux' ? 'plain light gray studio background' : '')
  return fillSlots(template, { [POSE_SLOT]: framedText(poseText(pose, family), pose.framing, family), [SCENE_SLOT]: place, [LIGHT_SLOT]: light })
}

/** The image node of the scene; added only when a group has a scene picture. */
export const SCENE_NODE = '70'

/** The finished picture is brought to this size, so the app knows the pixels of the part it enlarges. */
export const CLOSE_UP = { node: '81', width: 1536, height: 2048 } as const

/**
 * FLUX.2 keeps the first image and changes it to match the others, so the pose comes first.
 * With `dressing`, the outfit is left out of the first pass and put on in a second one. With all three images in
 * one pass, the legs of the outfit picture sometimes show up as an extra leg.
 */
export function poseFirstConfig(config: ApiConfig, dressing?: string, { characterSheet = false, scene = false, closeUp }: { characterSheet?: boolean; scene?: boolean; closeUp?: string } = {}): ApiConfig {
  if (promptFamily(config) !== 'flux') return config
  const params = config.comfyuiParams
  const workflow = JSON.parse(params.workflowJson)
  const ofClass = (name: string) => Object.entries<any>(workflow).filter(([, node]) => node.class_type === name)
  let conditioning = [params.promptNodeId, 0]
  for (const id of dressing ? [params.poseNodeId, params.portraitNodeId] : [params.poseNodeId, params.portraitNodeId, params.costumeNodeId]) {
    const reference = workflow[`${id}3`]
    if (reference?.class_type !== 'ReferenceLatent') continue
    reference.inputs.conditioning = conditioning
    conditioning = [`${id}3`, 0]
  }
  if (scene) {
    const add = (id: string, class_type: string, title: string, inputs: Record<string, unknown>) => { workflow[id] = { inputs, class_type, _meta: { title } } }
    const [, encode] = ofClass('VAEEncode')[0]
    add(SCENE_NODE, 'LoadImage', '场景参考 (Scene)', { image: 'reference.png' })
    add(`${SCENE_NODE}1`, 'ImageScaleToTotalPixels', '场景参考 · 缩放', { image: [SCENE_NODE, 0], upscale_method: 'lanczos', megapixels: 1.0, resolution_steps: 16 })
    add(`${SCENE_NODE}2`, 'VAEEncode', '场景参考 · 编码', { pixels: [`${SCENE_NODE}1`, 0], vae: encode.inputs.vae })
    add(`${SCENE_NODE}3`, 'ReferenceLatent', '场景参考 · 参考', { conditioning, latent: [`${SCENE_NODE}2`, 0] })
    conditioning = [`${SCENE_NODE}3`, 0]
  }
  for (const [, node] of ofClass('CFGGuider')) node.inputs.positive = conditioning
  for (const [, node] of ofClass('ConditioningZeroOut')) node.inputs.conditioning = conditioning

  const [[, guider], [, sampler], [decodeId, decode], [, save]] = [ofClass('CFGGuider')[0], ofClass('SamplerCustomAdvanced')[0], ofClass('VAEDecode')[0], ofClass('SaveImage')[0]]
  if (dressing) {
    // The first pass takes only the face from the portrait. Smaller, it no longer sets the size of the head, and runs faster.
    const portrait = workflow[`${params.portraitNodeId}1`]
    if (portrait?.class_type === 'ImageScaleToTotalPixels' && !characterSheet) portrait.inputs.megapixels = 0.25
    const add = (id: string, class_type: string, title: string, inputs: Record<string, unknown>) => { workflow[id] = { inputs, class_type, _meta: { title } } }
    const outfit = params.costumeNodeId
    add('60', 'CLIPTextEncode', '第二步提示词 · 换装', { text: dressing, clip: workflow[params.promptNodeId].inputs.clip })
    add('61', 'VAEEncode', '第一步结果 · 编码', { pixels: [decodeId, 0], vae: decode.inputs.vae })
    add('62', 'ReferenceLatent', '第一步结果 · 参考', { conditioning: ['60', 0], latent: ['61', 0] })
    workflow[`${outfit}3`].inputs.conditioning = ['62', 0]
    add('63', 'ConditioningZeroOut', '第二步空反向条件', { conditioning: [`${outfit}3`, 0] })
    add('64', 'CFGGuider', '第二步 CFG 引导', { ...guider.inputs, positive: [`${outfit}3`, 0], negative: ['63', 0] })
    add('65', 'RandomNoise', '第二步随机噪声', { noise_seed: 20261226 })
    add('66', 'SamplerCustomAdvanced', '第二步采样', { ...sampler.inputs, noise: ['65', 0], guider: ['64', 0] })
    add('67', 'VAEDecode', '第二步 VAE 解码', { ...decode.inputs, samples: ['66', 0] })
    save.inputs.images = ['67', 0]
  }
  const [[, scheduler] = [], [, latent] = []] = [ofClass('Flux2Scheduler')[0], ofClass('EmptyFlux2LatentImage')[0]]
  if (closeUp && scheduler && latent) {
    const { node: crop, width, height } = CLOSE_UP
    const add = (id: string, class_type: string, title: string, inputs: Record<string, unknown>) => { workflow[id] = { inputs, class_type, _meta: { title: `特写 · ${title}` } } }
    add('80', 'ImageScale', '统一尺寸', { image: save.inputs.images, upscale_method: 'lanczos', width, height, crop: 'disabled' })
    // The part follows from the pose, so the generator fills it in.
    add(crop, 'ImageCrop', '取景', { image: ['80', 0], width, height, x: 0, y: 0 })
    add('82', 'ImageScaleToTotalPixels', '放大', { image: [crop, 0], upscale_method: 'lanczos', megapixels: 1.0, resolution_steps: 16 })
    add('83', 'VAEEncode', '编码', { pixels: ['82', 0], vae: decode.inputs.vae })
    add('84', 'CLIPTextEncode', '提示词', { text: closeUp, clip: workflow[params.promptNodeId].inputs.clip })
    add('85', 'ReferenceLatent', '参考', { conditioning: ['84', 0], latent: ['83', 0] })
    add('86', 'ConditioningZeroOut', '空反向条件', { conditioning: ['85', 0] })
    add('87', 'CFGGuider', 'CFG 引导', { ...guider.inputs, positive: ['85', 0], negative: ['86', 0] })
    add('88', 'RandomNoise', '随机噪声', { noise_seed: 20261227 })
    add('89', 'GetImageSize', '尺寸', { image: ['82', 0] })
    add('90', 'Flux2Scheduler', '调度', { ...scheduler.inputs, width: ['89', 0], height: ['89', 1] })
    add('91', 'EmptyFlux2LatentImage', '画布', { ...latent.inputs, width: ['89', 0], height: ['89', 1] })
    add('92', 'SamplerCustomAdvanced', '采样', { ...sampler.inputs, noise: ['88', 0], guider: ['87', 0], sigmas: ['90', 0], latent_image: ['91', 0] })
    add('93', 'VAEDecode', 'VAE 解码', { ...decode.inputs, samples: ['92', 0] })
    save.inputs.images = ['93', 0]
  }
  const workflowJson = JSON.stringify(workflow)
  // The nodes keep their ids, so changed parameters still apply to the reordered workflow.
  const parameterOverrides = params.parameterOverrides && params.parameterOverrides.workflowId === workflowIdentity(params.workflowJson)
    ? { ...params.parameterOverrides, workflowId: workflowIdentity(workflowJson) } : undefined
  return { ...config, comfyuiParams: { ...params, workflowJson, parameterOverrides } }
}
