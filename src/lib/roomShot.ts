// A shot in a measured place, in two steps. With the figure standing in a busy place the image model followed it only
// roughly: people got crossed or extra legs, another size or a second head. In front of plain white it follows the pose.
// So the person is shot on white first, through the camera of the place, then put into it and drawn again in its light.
import { type Cut, type Framing, isCloseUp, showsFace } from '@/lib/framing'
import type { ComfyWorkflow } from '@/services/aiShared'

export const WHITE_ROOM = 'a plain pure white background without shadows or objects'

/**
 * `words` is what the user wrote about the place. `light` replaces the light that the place has in its picture. In a
 * dark setup both are dark already: asked for once more, the face disappears in the shadow.
 */
export const blendPrompt = (picture: string, { words = '', light = '', dark = false, table = false, framing }: { words?: string; light?: string; dark?: boolean; table?: boolean; framing?: Framing } = {}) => {
  const showsGround = !framing || !isCloseUp(framing) || framing === 'legs' || framing === 'shoes'
  return [
    // Named by its part ("only the legs from the hips to the feet"), a close-up of a lying person got a second pair of legs.
    `Image 1 is a photo montage: a person was pasted into a place. Make it one ${picture}.${isCloseUp(framing) ? ' It is a close-up of one person: the picture ends where image 1 ends.' : ''}`,
    showsFace(framing)
      ? 'The person keeps exactly the same pose, position, size, face, hair, clothes and shoes. The face is that of image 2.'
      : 'Everything keeps exactly the same position, size, shape and color.',
    // Without it an arm in the shadow may move. The name of the pose is no help: "hand on hip" moves both.
    isCloseUp(framing) ? '' : 'Every arm, hand, leg and foot stays where it is in image 1.',
    dark
      ? `The place stays exactly as it is, dim and dark. The person keeps the light and the shadows of the montage and is brighter than the place.${showsFace(framing) ? ' The face is clearly visible.' : ''}`
      : light
        ? `The place keeps its walls, ground, objects and camera, but has a new light, the same as on the person. Light: ${light}.`
        : 'The place stays exactly as it is. Its light falls on the person.',
    table && !isCloseUp(framing) ? 'The person sits on a chair at a table: the chair and the table are whole, with the full table top and all legs.' : '',
    // "Rests on the ground" made people who stand sit down, or gave them a second pair of legs.
    `${showsGround ? 'The person touches the ground at the same places as in image 1. ' : ''}No white or gray paper, sheet or outline is left around the person: the place shows there.`,
    words ? `${words}.` : '',
    'No text, logo or watermark.',
  ].filter(Boolean).join('\n')
}

/** The empty place and the shape of the figure in it, both as large as PLATE. */
export interface RoomPaste {
  plate: string
  mask: string
  /** Where the person goes, and which part of the shot on white that is: all of it, or less in a close-up. */
  to: Cut
  from: Cut
  /** How high the whole shot on white would be in the place. */
  size: number
  /** Light and shadow of a chosen setup on the person. */
  shading?: string
}
export const PLATE = { width: 1200, height: 1600 }

/** Makes a copy of the shot on white that shows where the backdrop is. White clothes on white cannot be told apart otherwise. */
export const GREEN_COPY = [
  'Replace the background and the floor of image 1 with one flat, even, pure green color (#00FF00), without shadows.',
  'The person keeps exactly the same pose, position, size, face, hair, clothes and shoes. White clothes and white shoes stay white.',
  'Everything that the person holds, wears, sits on or leans on stays too.',
].join('\n')

/** `person` is the part of the view that is shot on white and `seen` the one that the picture shows. */
export function pastePlace(person: Cut, seen: Cut): Pick<RoomPaste, 'to' | 'from' | 'size'> | null {
  const [left, top] = [Math.max(person.x, seen.x), Math.max(person.y, seen.y)]
  const [right, bottom] = [Math.min(person.x + person.width, seen.x + seen.width), Math.min(person.y + person.height, seen.y + seen.height)]
  if (right <= left || bottom <= top) return null
  const inside = (of: Cut): Cut => {
    const zoom = PLATE.width / of.width
    const [x, y] = [Math.round((left - of.x) * zoom), Math.round((top - of.y) * zoom)]
    return { x, y, width: Math.min(PLATE.width - x, Math.round((right - left) * zoom)), height: Math.min(PLATE.height - y, Math.round((bottom - top) * zoom)) }
  }
  return { to: inside(seen), from: inside(person), size: Math.round((person.height * PLATE.width) / seen.width) }
}

/** The part of the place around the figure with some air for hair and clothes, in pixels of the place. */
export function personCut(box: { left: number; right: number; top: number; bottom: number }, width: number, height: number): Cut {
  const shape = width / height
  const h = Math.min(height, Math.max((box.bottom - box.top) / 0.82, (box.right - box.left) / 0.82 / shape)), w = h * shape
  const place = (middle: number, size: number, max: number) => Math.round(Math.min(Math.max(0, middle - size / 2), max - size))
  return { x: place((box.left + box.right) / 2, w, width), y: place((box.top + box.bottom) / 2, h, height), width: Math.round(w), height: Math.round(h) }
}

/** The nodes that hold what the app fills in. */
export const ROOM_SHOT = { plate: '100', mask: '101', prompt: '113', shading: '124' } as const

/**
 * Puts the finished person into the place and draws the picture again. Whatever used the finished picture gets the new
 * one. Null when the workflow is not one of ours.
 */
export function withRoomShot(workflow: ComfyWorkflow, { from, to, size }: Pick<RoomPaste, 'to' | 'from' | 'size'>, portraitNodeId: string, prompt: string, { lit = false, dark = false, face = true } = {}): ComfyWorkflow | null {
  const next: ComfyWorkflow = structuredClone(workflow)
  const first = (name: string) => Object.entries(next).find(([, node]) => node.class_type === name)
  const [person, sampler, guider, scheduler, latent, words, noise] = ['VAEDecode', 'SamplerCustomAdvanced', 'CFGGuider', 'Flux2Scheduler', 'EmptyFlux2LatentImage', 'CLIPTextEncode', 'RandomNoise'].map(first)
  const portrait = next[`${portraitNodeId}2`]
  if (!person || !sampler || !guider || !scheduler || !latent || !words || !noise || portrait?.class_type !== 'VAEEncode') return null
  const { x, y, width, height } = to
  const vae = person[1].inputs.vae
  const add = (id: string, class_type: string, title: string, inputs: Record<string, unknown>) => { next[id] = { inputs, class_type, _meta: { title: `场景合成 · ${title}` } } }
  for (const node of Object.values(next)) {
    for (const [name, value] of Object.entries(node.inputs)) if (Array.isArray(value) && value[0] === person[0]) node.inputs[name] = ['119', 0]
  }
  add(ROOM_SHOT.plate, 'LoadImage', '场景', { image: 'plate.png' })
  add(ROOM_SHOT.mask, 'LoadImageMask', '人体轮廓', { image: 'mask.png', channel: 'red' })
  add('102', 'ImageScale', '统一尺寸', { image: [person[0], 0], upscale_method: 'lanczos', ...PLATE, crop: 'disabled' })
  /** The part of the person that is in the picture, in the size it has there. */
  const inPlace = (id: string, image: string) => {
    add(id, 'ImageCrop', '入镜部分', { image: [image, 0], ...from })
    add(`${id}1`, 'ImageScale', '人物大小', { image: [id, 0], upscale_method: 'lanczos', width, height, crop: 'disabled' })
    return [`${id}1`, 0]
  }
  const flat = inPlace('126', '102')
  // The person may reach out of the outline of the figure, for example with a shoe that is nearer to the camera. So what
  // is not white near the outline belongs to them too, and small gaps in it are closed: white shoes, lace.
  // A white edge around the outline is gone after the last step, but stays visible in a dark place.
  const [margin, edge, gap] = [Math.min(200, Math.round(size * 0.15)), Math.round(size * (dark ? -0.015 : 0.012)), Math.round(size * 0.04)]
  add('103', 'CropMask', '轮廓取景', { mask: [ROOM_SHOT.mask, 0], x, y, width, height })
  add('104', 'GrowMask', '头发与衣物的余量', { mask: ['103', 0], expand: margin, tapered_corners: true })
  const notWhite = ['red', 'green', 'blue'].map((channel, index) => {
    const id = `105${index + 1}`
    add(id, 'ImageToMask', '颜色通道', { image: flat, channel })
    add(`106${index + 1}`, 'InvertMask', '反相', { mask: [id, 0] })
    add(`107${index + 1}`, 'ThresholdMask', '非白色部分', { mask: [`106${index + 1}`, 0], value: 0.16 })
    return [`107${index + 1}`, 0]
  })
  add('1081', 'MaskComposite', '合并', { destination: notWhite[0], source: notWhite[1], x: 0, y: 0, operation: 'or' })
  add('1082', 'MaskComposite', '合并', { destination: ['1081', 0], source: notWhite[2], x: 0, y: 0, operation: 'or' })
  add('1083', 'GrowMask', '填补空隙', { mask: ['1082', 0], expand: gap, tapered_corners: true })
  add('1084', 'GrowMask', '填补空隙', { mask: ['1083', 0], expand: -gap, tapered_corners: true })
  add('108', 'MaskComposite', '余量内的人物', { destination: ['104', 0], source: ['1084', 0], x: 0, y: 0, operation: 'multiply' })
  add('109', 'GrowMask', '轮廓', { mask: ['103', 0], expand: edge, tapered_corners: true })
  add('1091', 'MaskComposite', '轮廓与人物', { destination: ['108', 0], source: ['109', 0], x: 0, y: 0, operation: 'or' })
  // The person never fills the outline of the figure exactly. What is green in the copy, but not in the shot, is only
  // backdrop: it stayed as a white patch. When the copy fails, nothing is green and the outline counts alone.
  const isClose = from.width * from.height < PLATE.width * PLATE.height * 0.8
  add('140', 'ImageScaleToTotalPixels', '绿幕副本尺寸', { image: ['102', 0], upscale_method: 'lanczos', megapixels: isClose ? 1.0 : 0.6, resolution_steps: 16 })
  add('141', 'CLIPTextEncode', '绿幕提示词', { text: GREEN_COPY, clip: words[1].inputs.clip })
  add('142', 'VAEEncode', '编码', { pixels: ['140', 0], vae })
  add('143', 'ReferenceLatent', '参考', { conditioning: ['141', 0], latent: ['142', 0] })
  add('144', 'ConditioningZeroOut', '空反向条件', { conditioning: ['143', 0] })
  add('145', 'CFGGuider', 'CFG 引导', { ...guider[1].inputs, positive: ['143', 0], negative: ['144', 0] })
  add('146', 'GetImageSize', '尺寸', { image: ['140', 0] })
  add('147', 'Flux2Scheduler', '调度', { ...scheduler[1].inputs, width: ['146', 0], height: ['146', 1] })
  add('148', 'EmptyFlux2LatentImage', '画布', { ...latent[1].inputs, width: ['146', 0], height: ['146', 1] })
  add('149', 'SamplerCustomAdvanced', '采样', { ...sampler[1].inputs, noise: [noise[0], 0], guider: ['145', 0], sigmas: ['147', 0], latent_image: ['148', 0] })
  add('150', 'VAEDecode', 'VAE 解码', { samples: ['149', 0], vae })
  add('151', 'ImageScale', '统一尺寸', { image: ['150', 0], upscale_method: 'lanczos', ...PLATE, crop: 'disabled' })
  /** Where green is stronger than red and than blue by more than `value`. */
  const greenIn = (id: string, image: unknown, value: number) => {
    for (const [index, channel] of ['red', 'green', 'blue'].entries()) add(`${id}${index + 1}`, 'ImageToMask', '颜色通道', { image, channel })
    for (const [index, other] of [`${id}1`, `${id}3`].entries()) {
      add(`${id}${index + 4}`, 'MaskComposite', '绿色差值', { destination: [`${id}2`, 0], source: [other, 0], x: 0, y: 0, operation: 'subtract' })
      add(`${id}${index + 6}`, 'ThresholdMask', '绿色部分', { mask: [`${id}${index + 4}`, 0], value })
    }
    add(`${id}8`, 'MaskComposite', '绿色', { destination: [`${id}6`, 0], source: [`${id}7`, 0], x: 0, y: 0, operation: 'multiply' })
    return [`${id}8`, 0]
  }
  const green = greenIn('153', inPlace('152', '151'), 0.12)
  add('154', 'GrowMask', '白边', { mask: green, expand: Math.max(1, Math.round(size * 0.002)), tapered_corners: true })
  // Nothing dark is backdrop: dark jeans can get a green tint in the copy.
  const greenClothes = greenIn('155', flat, 0.04)
  add('164', 'InvertMask', '反相', { mask: ['1551', 0] })
  add('165', 'ThresholdMask', '深色部分', { mask: ['164', 0], value: 0.5 })
  add('166', 'MaskComposite', '一定是人物', { destination: greenClothes, source: ['165', 0], x: 0, y: 0, operation: 'or' })
  add('156', 'MaskComposite', '只去掉背景', { destination: ['154', 0], source: ['166', 0], x: 0, y: 0, operation: 'subtract' })
  // White clothes reach out of the figure too. What is not green belongs to the person, if the copy has a green backdrop
  // at all: its share of the picture is measured on a single pixel.
  add('157', 'MaskToImage', '绿色占比', { mask: green })
  add('158', 'ImageScale', '绿色占比', { image: ['157', 0], upscale_method: 'area', width: 1, height: 1, crop: 'disabled' })
  add('159', 'ImageScale', '绿色占比', { image: ['158', 0], upscale_method: 'nearest-exact', width, height, crop: 'disabled' })
  add('160', 'ImageToMask', '绿色占比', { image: ['159', 0], channel: 'red' })
  add('161', 'ThresholdMask', '副本有绿幕', { mask: ['160', 0], value: 0.15 })
  add('162', 'MaskComposite', '余量内', { destination: ['104', 0], source: ['161', 0], x: 0, y: 0, operation: 'multiply' })
  add('163', 'MaskComposite', '轮廓外的衣物', { destination: ['1091', 0], source: ['162', 0], x: 0, y: 0, operation: 'or' })
  add('110', 'MaskComposite', '人物遮罩', { destination: ['163', 0], source: ['156', 0], x: 0, y: 0, operation: 'subtract' })
  // Around the person the white shot only darkens the place: white disappears and the contact shadows stay.
  // The backdrop is not quite white, so it is brightened first. Otherwise the margin shows as a gray shape.
  add('128', 'ImageCrop', '人物处的场景', { image: [ROOM_SHOT.plate, 0], x, y, width, height })
  add('131', 'ImageBlend', '提亮白背景', { image1: flat, image2: flat, blend_factor: 1, blend_mode: 'screen' })
  add('129', 'ImageBlend', '投影', { image1: ['128', 0], image2: ['131', 0], blend_factor: 1, blend_mode: 'multiply' })
  add('130', 'ImageCompositeMasked', '投影放入场景', { destination: [ROOM_SHOT.plate, 0], source: ['129', 0], x, y, resize_source: false, mask: ['104', 0] })
  let source = flat
  if (lit) {
    add(ROOM_SHOT.shading, 'LoadImage', '布光的明暗', { image: 'shading.png' })
    add('125', 'ImageBlend', '按布光着色', { image1: ['102', 0], image2: [ROOM_SHOT.shading, 0], blend_factor: 1, blend_mode: 'multiply' })
    source = inPlace('127', '125')
  }
  add('111', 'ImageCompositeMasked', '放入场景', { destination: ['130', 0], source, x, y, resize_source: false, mask: ['110', 0] })
  add('112', 'ImageScaleToTotalPixels', '缩放', { image: ['111', 0], upscale_method: 'lanczos', megapixels: 1.0, resolution_steps: 16 })
  add(ROOM_SHOT.prompt, 'CLIPTextEncode', '提示词', { text: prompt, clip: words[1].inputs.clip })
  add('114', 'VAEEncode', '编码', { pixels: ['112', 0], vae })
  add('115', 'ReferenceLatent', '参考', { conditioning: [ROOM_SHOT.prompt, 0], latent: ['114', 0] })
  if (face) add('116', 'ReferenceLatent', '人像参考', { conditioning: ['115', 0], latent: [`${portraitNodeId}2`, 0] })
  const positive = [face ? '116' : '115', 0]
  add('117', 'ConditioningZeroOut', '空反向条件', { conditioning: positive })
  add('118', 'CFGGuider', 'CFG 引导', { ...guider[1].inputs, positive, negative: ['117', 0] })
  add('120', 'GetImageSize', '尺寸', { image: ['112', 0] })
  add('121', 'Flux2Scheduler', '调度', { ...scheduler[1].inputs, width: ['120', 0], height: ['120', 1] })
  // From nothing, not from the montage: that kept the white edge around the person and gave no shadow on the ground.
  add('122', 'EmptyFlux2LatentImage', '画布', { ...latent[1].inputs, width: ['120', 0], height: ['120', 1] })
  add('123', 'SamplerCustomAdvanced', '采样', { ...sampler[1].inputs, noise: [noise[0], 0], guider: ['118', 0], sigmas: ['121', 0], latent_image: ['122', 0] })
  add('119', 'VAEDecode', 'VAE 解码', { samples: ['123', 0], vae })
  return next
}
