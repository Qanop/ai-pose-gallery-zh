// Outfits taken from photos and drawings. The result looks like the outfit library: the clothes alone, no person.
import { type GenerationJob, proposalConfig, type SourcePhoto, subjectRecipe } from '@/lib/photoshoot'
import { fillSlots, type PromptFamily, promptFamily } from '@/lib/shotPrompt'
import type { ApiConfig, CostumeItem } from '@/types/gallery'

/** real: the same clothes. cosplay: a sewn costume, for anime and other drawings. */
export type OutfitStyle = 'real' | 'cosplay'

export interface OutfitPhoto extends SourcePhoto {
  style: OutfitStyle
}

export const OUTFIT_SLOT = '{outfit}'
export const STYLE_SLOT = '{style}'

/** A library outfit that shows the expected layout; only sent to services that need two images. */
export const OUTFIT_STYLE_IMAGE = 'img/costume/WIN-0047.webp'

const STYLE_TEXT: Record<OutfitStyle, Record<PromptFamily, string>> = {
  real: {
    flux: 'Real clothes with natural fabric, seams and folds.',
    default: '真实服装，保留自然的面料、缝线与褶皱',
  },
  cosplay: {
    flux: 'A real, professionally sewn cosplay costume made of real materials, with visible seams, texture and folds. Photorealistic, not a drawing.',
    default: '真实缝制的高品质 Cosplay 服装，使用真实面料，可见缝线、织纹与褶皱，照片质感，不是绘画',
  },
}

const TEMPLATES: Record<PromptFamily, string> = {
  flux: [
    'Cut the complete outfit out of image 1 and show it alone as a product photo, like floating clothes.',
    // The words matter most: without them the model leaves out shoes and socks, or everything a seated person hides.
    `The outfit: ${OUTFIT_SLOT}. Every item named here is in the picture.`,
    STYLE_SLOT,
    // Told only to leave out the skin, the model fills bare legs with trousers. It has to hear that a gap is right.
    'There is no body: no person, no mannequin, no head, no hair, no arms, no hands, no legs. Where image 1 shows bare skin there is nothing at all, only the empty gray background.',
    'Same colors, patterns, lengths and details as in image 1. Never add trousers, leggings, socks or shoes that are not in image 1.',
    'The clothes keep the shape of a standing body seen from the front, sleeves hanging down. Everything from collar to shoes is in frame, centered, on a plain light gray studio background. No text, logo or watermark.',
  ].join('\n'),
  default: [
    '请提取图2中人物穿着的整套服装，单独展示为一张服装商品图。',
    '• 展示方式：图1只提供展示方式，即隐形人台、正面站立、浅灰棚拍背景。不要采用图1的任何服装。',
    `• 服装说明（以此为准）：${OUTFIT_SLOT}`,
    `• 质感：${STYLE_SLOT}。`,
    '• 每件单品、鞋袜与配饰的颜色、花纹、长度与细节都与图2一致；只保留图2中能看到的单品，不要添加裤子、打底裤、连裤袜、袜子或靴子。',
    '• 画面中没有人物、五官、头发、皮肤、手脚或人台。图2中露出皮肤的地方保持空白，只有背景：例如裙摆与袜子之间是空的，袜子和鞋单独立在地面上。',
    '整套服装从领口到鞋完整入镜，居中。不要文字、标志或水印。',
  ].join('\n'),
}

export const outfitTemplate = (family: PromptFamily) => TEMPLATES[family]

/** Outfit pictures are always upright, whatever the shape of the source. */
function outfitConfig(config: ApiConfig): ApiConfig {
  const next = proposalConfig(config, 'portrait')
  if (promptFamily(config) !== 'flux') return next
  const workflow = JSON.parse(next.comfyuiParams.workflowJson)
  for (const node of Object.values<any>(workflow)) {
    if (['Flux2Scheduler', 'EmptyFlux2LatentImage'].includes(node.class_type)) Object.assign(node.inputs, { width: 896, height: 1184 })
  }
  return { ...next, comfyuiParams: { ...next.comfyuiParams, workflowJson: JSON.stringify(workflow) } }
}

export function outfitJobs(photo: OutfitPhoto, count: number, config: ApiConfig, template?: string): GenerationJob[] {
  const family = promptFamily(config)
  const prompt = fillSlots(template ?? outfitTemplate(family), { [OUTFIT_SLOT]: photo.hint ?? '', [STYLE_SLOT]: STYLE_TEXT[photo.style][family] })
  return Array.from({ length: count }, () => ({
    label: photo.name,
    recipe: subjectRecipe(photo.url, family === 'flux' ? undefined : OUTFIT_STYLE_IMAGE),
    prompt,
    config: outfitConfig(config),
    target: { kind: 'outfit', photoId: photo.id },
  }))
}

/** Works everywhere an uploaded outfit works. The description is what the prompts say about it. */
export function customOutfit(id: string, name: string, url: string, description = ''): CostumeItem {
  return { id, source: 'upload', 分类: '上传', 服装名称: name, 标签: [], 关键词: description.trim(), 缩略图: url, 预览图: url, 原图: url, 检索: name }
}
