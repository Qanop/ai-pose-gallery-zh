// How much of a person a shot shows. The picture that the image model traces is cut around the head, so the size of the
// person does not depend on words alone.
import { ARMS, HEAD } from '@/lib/bodyFigure'

/** Missing means the whole body. */
export const FRAMINGS = ['knees', 'waist', 'close', 'face', 'top', 'belt', 'skirt'] as const
export type Framing = (typeof FRAMINGS)[number]

type Wide = 'knees' | 'waist'
/**
 * A few gray shapes are too little for the image model: it draws a whole person instead. So a close-up is shot in one of
 * these sizes first, and then its part of the finished picture is enlarged and drawn again with more detail.
 */
const SHOT_AS: Record<Framing, Wide> = { knees: 'knees', waist: 'waist', close: 'waist', face: 'waist', top: 'waist', belt: 'waist', skirt: 'knees' }
export const shotAs = (framing: Framing) => SHOT_AS[framing]
/** How much of an outfit picture is used. With the shoes in it, the image model zooms out until they fit into the shot. */
export const OUTFIT_PART: Record<Wide, number> = { knees: 0.85, waist: 0.62 }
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
  hips: { x: number; y: number }
}

/** The height of the picture in heads, and where its middle is: 0 at the head, 1 at the hips. */
const SIZES: Record<Framing, { height: number; down: number }> = {
  knees: { height: 6.2, down: 0.72 },
  waist: { height: 4.1, down: 0.36 },
  close: { height: 2.4, down: 0.1 },
  face: { height: 1.5, down: 0 },
  top: { height: 2.2, down: 0.48 },
  belt: { height: 2.2, down: 0.8 },
  skirt: { height: 2.4, down: 1 },
}

export interface Cut { x: number; y: number; width: number; height: number }

/** The part of a `width` x `height` picture to show, in pixels. Follows a leaning or lying body and never leaves the picture. */
export function frameCut(framing: Framing, head: HeadSpot, width: number, height: number, shape: number): Cut {
  const { height: heads, down } = SIZES[framing]
  const [dx, dy] = [head.hips.x - head.x, head.hips.y - head.y]
  // The picture is narrower than it is high, so a lying body needs a larger one.
  const across = dx || dy ? Math.hypot(dx * shape, dy) / Math.hypot(dx, dy) : 1
  const h = Math.min((heads * head.size) / across, height, width / shape), w = h * shape
  const place = (middle: number, size: number, max: number) => Math.min(Math.max(0, middle - size / 2), max - size)
  return { x: place(head.x + dx * down, w, width), y: place(head.y + dy * down, h, height), width: w, height: h }
}

/** Where the close-up is inside `wide`, a part of the picture that `head` was measured in, as shares of `wide`. */
export function closeUpCut(framing: Framing, head: HeadSpot, wide: Cut, shape: number): Cut {
  const inside = (point: { x: number; y: number }) => ({ x: point.x - wide.x, y: point.y - wide.y })
  const cut = frameCut(framing, { ...inside(head), size: head.size, hips: inside(head.hips) }, wide.width, wide.height, shape)
  return { x: cut.x / wide.width, y: cut.y / wide.height, width: cut.width / wide.width, height: cut.height / wide.height }
}

const WIDE_WORDS: Record<Wide, string> = {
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
}

const FEET = /\b(?:foot|feet|ankles?|toes?|lower legs?)\b|脚|小腿/i

/** The description of a pose for this shot size: what is outside the picture is left out, or the model shows more. */
export function framedText(text: string, framing: Framing | undefined, family: 'flux' | 'default'): string {
  if (!framing) return text
  const [first = '', ...parts] = text.split(/[，,、]/).map((part) => part.trim()).filter(Boolean)
  if (family === 'flux') return [first, ...parts.filter((part) => shotAs(framing) === 'knees' || ARMS.test(part) || !FEET.test(part)), WIDE_WORDS[shotAs(framing)]].join(', ')
  const garment = framing === 'top' || framing === 'belt' || framing === 'skirt'
  return [first, ...parts.filter((part) => framing === 'knees' || !(FEET.test(part) || (garment && HEAD.test(part)))), WORDS[framing]].join('，')
}

const CLOSE_UPS: Partial<Record<Framing, string>> = {
  close: 'the head and shoulders', face: 'the face', top: 'the top of the outfit between shoulders and waist',
  belt: 'the waist of the outfit with its fastenings and the lower edge of the top', skirt: 'the skirt or shorts of the outfit with seams, pockets and hem, as in a shop catalog',
}

/** Draws the enlarged part again. A picture of the outfit or the face next to it would bring back its own framing. */
export const closeUpPrompt = (framing: Framing, picture: string) =>
  `Image 1 is an enlarged part of a picture and a little soft. Make it a sharp high-resolution ${picture} of exactly the same view. The framing, the pose, every shape and its size, the light and the colors stay the same. It shows ${CLOSE_UPS[framing]}. Only fine detail is added: ${framing === 'close' || framing === 'face' ? 'hair, skin and eyes' : 'the weave of the fabric, stitching, metal and edges. Stockings and gloves keep their fabric and color'}. Nothing is added, moved or zoomed. No text, logo or watermark.`
