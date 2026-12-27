// How much of a person a shot shows. The picture that the image model traces is cut around the head, so the size of the
// person does not depend on words alone.
import { ARMS, HEAD } from '@/lib/bodyFigure'

/** Missing means the whole body. */
export const FRAMINGS = ['knees', 'waist', 'close', 'face', 'top', 'belt', 'skirt', 'legs', 'shoes'] as const
export type Framing = (typeof FRAMINGS)[number]

type Wide = 'full' | 'knees' | 'waist'
/**
 * A few gray shapes are too little for the image model: it draws a whole person instead. So a close-up is shot in one of
 * these sizes first, and then its part of the finished picture is enlarged and drawn again with more detail.
 */
const SHOT_AS: Record<Framing, Wide> = { knees: 'knees', waist: 'waist', close: 'waist', face: 'waist', top: 'waist', belt: 'waist', skirt: 'knees', legs: 'full', shoes: 'full' }
export const shotAs = (framing: Framing) => SHOT_AS[framing]
/** The size in which the shot starts when that leaves out a part of the person. */
export const cutAs = (framing?: Framing) => (framing && SHOT_AS[framing] !== 'full' ? SHOT_AS[framing] as Exclude<Wide, 'full'> : undefined)
/** How much of an outfit picture is used. With the shoes in it, the image model zooms out until they fit into the shot. */
export const OUTFIT_PART: Record<Wide, number> = { full: 1, knees: 0.85, waist: 0.62 }
const SHOES = /\b(?:boots?|booties|shoes?|heels?|pumps|sneakers|loafers|sandals|slippers|flats|mary janes?|oxfords?|clogs)\b|鞋|靴/i
/** The outfit description without what no closer shot shows. */
export const withoutShoes = (words: string) => words.split(/\s*[,，、·]\s*/).filter((part) => part && !SHOES.test(part)).join(', ')
export const onlyShoes = (words: string) => words.split(/\s*[,，、・·]\s*/).filter((part) => SHOES.test(part)).join(', ')
export const isCloseUp = (framing?: Framing) => Boolean(framing) && SHOT_AS[framing!] !== framing

export interface HeadSpot {
  x: number
  y: number
  /** From the chin to the top of the head. */
  size: number
  /** The middle of the hips. */
  hips: Spot
  /** For the legs and shoes; without them the person is taken as standing. */
  knees?: Spot[]
  feet?: Spot[]
}
/** `size` is how large a head would be there: a foot near the camera looks bigger. */
interface Spot { x: number; y: number; size?: number }

/** The height of the picture in heads, and where its middle is: 0 at the head, 1 at the hips. */
const SIZES: Record<Exclude<Framing, 'legs' | 'shoes'>, { height: number; down: number }> = {
  knees: { height: 6.2, down: 0.72 },
  waist: { height: 4.1, down: 0.36 },
  close: { height: 2.4, down: 0.1 },
  face: { height: 1.5, down: 0 },
  top: { height: 2.2, down: 0.48 },
  belt: { height: 2.2, down: 0.8 },
  skirt: { height: 2.4, down: 1 },
}

export interface Cut { x: number; y: number; width: number; height: number }

/** The hips are the middle of the body there, so the skirt above the legs stays in the picture. */
const AROUND = { hips: 0.7, knees: 0.6, feet: 0.75 }

function around(framing: 'legs' | 'shoes', { x, y, size, hips, knees = [], feet }: HeadSpot, shape: number) {
  const ankles = feet?.length ? feet : [{ x: hips.x + (hips.x - x) * 1.2, y: hips.y + (hips.y - y) * 1.2 }]
  const spots = [...ankles.map((spot) => ({ ...spot, room: AROUND.feet })), ...(framing === 'legs' ? [{ ...hips, room: AROUND.hips }, ...knees.map((spot) => ({ ...spot, room: AROUND.knees }))] : [])]
  const edge = (axis: 'x' | 'y', side: 1 | -1) => side * Math.max(...spots.map((spot) => side * spot[axis] + spot.room * (spot.size ?? size)))
  const [left, right, top, bottom] = [edge('x', -1), edge('x', 1), edge('y', -1), edge('y', 1)]
  return { x: (left + right) / 2, y: (top + bottom) / 2, height: Math.max(bottom - top, (right - left) / shape) }
}

/** The smallest cut with this shape around the whole picture; it can be larger than the picture. */
export function wholeCut(width: number, height: number, shape: number): Cut {
  const h = Math.max(height, width / shape), w = h * shape
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h }
}

/** The part of a `width` x `height` picture to show, in pixels. Follows a leaning or lying body and never leaves the picture. */
export function frameCut(framing: Framing, head: HeadSpot, width: number, height: number, shape: number): Cut {
  const place = (middle: number, size: number, max: number) => Math.min(Math.max(0, middle - size / 2), max - size)
  if (framing === 'legs' || framing === 'shoes') {
    const part = around(framing, head, shape)
    const h = Math.min(part.height, height, width / shape), w = h * shape
    return { x: place(part.x, w, width), y: place(part.y, h, height), width: w, height: h }
  }
  const { height: heads, down } = SIZES[framing]
  const [dx, dy] = [head.hips.x - head.x, head.hips.y - head.y]
  // The picture is narrower than it is high, so a lying body needs a larger one.
  const across = dx || dy ? Math.hypot(dx * shape, dy) / Math.hypot(dx, dy) : 1
  const h = Math.min((heads * head.size) / across, height, width / shape), w = h * shape
  return { x: place(head.x + dx * down, w, width), y: place(head.y + dy * down, h, height), width: w, height: h }
}

/** Where the close-up is inside `wide`, a part of the picture that `head` was measured in, as shares of `wide`. */
export function closeUpCut(framing: Framing, head: HeadSpot, wide: Cut, shape: number): Cut {
  const inside = <T extends Spot>(point: T): T => ({ ...point, x: point.x - wide.x, y: point.y - wide.y })
  const cut = frameCut(framing, { ...inside(head), hips: inside(head.hips), knees: head.knees?.map(inside), feet: head.feet?.map(inside) }, wide.width, wide.height, shape)
  return { x: cut.x / wide.width, y: cut.y / wide.height, width: cut.width / wide.width, height: cut.height / wide.height }
}

const WIDE_WORDS: Record<Exclude<Wide, 'full'>, string> = {
  knees: 'three-quarter shot, framed from the knees up like image 1',
  waist: 'medium shot, framed from the waist up like image 1, the head and upper body fill the picture',
}

/** For services that get the whole mannequin and only words about the size. */
const WORDS: Record<Framing, string> = {
  knees: '景别：七分身，画面从膝盖以上',
  waist: '景别：半身，画面从腰部以上，头与上半身占满画面',
  close: '景别：特写，只拍头部与肩部，脸部占据画面主体',
  face: '景别：脸部特写，脸部占满画面，眼睛与皮肤细节清晰',
  top: '景别：服装细节，只拍肩部到腰部的上衣，布料、缝线与扣件清晰',
  belt: '景别：服装细节，只拍腰部的腰带、扣件与衣摆，布料与缝线清晰',
  skirt: '景别：商品细节，只拍裙子或短裤，布料、口袋、扣件与下摆清晰',
  legs: '景别：商品细节，只拍胯部以下的双腿与鞋子，袜子或长裤的面料清晰',
  shoes: '景别：商品细节，只拍双脚与鞋子，材质、缝线、鞋底与扣件清晰',
}

const FEET = /\b(?:foot|feet|ankles?|toes?|lower legs?)\b|脚|小腿/i

/** The description of a pose for this shot size: what is outside the picture is left out, or the model shows more. */
export function framedText(text: string, framing: Framing | undefined, family: 'flux' | 'default'): string {
  const size = cutAs(framing)
  if (!framing || (family === 'flux' && !size)) return text
  const [first = '', ...parts] = text.split(/[，,、]/).map((part) => part.trim()).filter(Boolean)
  if (family === 'flux' && size) return [first, ...parts.filter((part) => size === 'knees' || ARMS.test(part) || !FEET.test(part)), WIDE_WORDS[size]].join(', ')
  const garment = !['knees', 'waist', 'close', 'face'].includes(framing)
  return [first, ...parts.filter((part) => framing === 'knees' || !((size && FEET.test(part)) || (garment && HEAD.test(part)))), WORDS[framing]].join('，')
}

const CLOSE_UPS: Partial<Record<Framing, string>> = {
  close: 'the head and shoulders', face: 'the face', top: 'the top of the outfit between shoulders and waist',
  belt: 'the waist of the outfit with its fastenings and the lower edge of the top', skirt: 'the skirt or shorts of the outfit with seams, pockets and hem, as in a shop catalog',
  legs: 'the legs from the hips to the feet with everything worn on them, as in a shop catalog', shoes: 'the feet with the shoes, as in a shop catalog',
}

export const partShown = (framing?: Framing) => (framing ? CLOSE_UPS[framing] : undefined)
export const showsFace = (framing?: Framing) => !framing || !isCloseUp(framing) || framing === 'close' || framing === 'face'

/** Draws the enlarged part again. A picture of the outfit or the face next to it would bring back its own framing. */
export const closeUpPrompt = (framing: Framing, picture: string) =>
  `Image 1 is an enlarged part of a picture and a little soft. Make it a sharp high-resolution ${picture} of exactly the same view. The framing, the pose, every shape and its size, the light and the colors stay the same. It shows ${CLOSE_UPS[framing]}. Only fine detail is added: ${framing === 'close' || framing === 'face' ? 'hair, skin and eyes' : framing === 'shoes' ? 'the material of the shoes and its stitching. Stockings keep their fabric and color' : 'the weave of the fabric, stitching, metal and edges. Stockings and gloves keep their fabric and color'}. Nothing is added, moved or zoomed. No text, logo or watermark.`
