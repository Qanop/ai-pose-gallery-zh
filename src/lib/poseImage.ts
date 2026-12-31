// The pose image of a shot, redrawn with the proportions of an adult of about 160-175 cm.
import { closeUpCut, type Cut, cutAs, frameCut, type Framing, type HeadSpot, isCloseUp, OUTFIT_PART, shotAs, wholeCut } from '@/lib/framing'
import type { RoomPaste } from '@/lib/roomShot'
import { LIBRARY_HEADS } from '@/lib/poseHeads'
import { farthest, figureBox, findHead, type HeadOval, headScale, neckPoint, type Pixels, shrinkHead, SLIM, withoutHelperLines } from '@/lib/poseProportions'
import { poseImagePath } from '@/lib/recipeImages'
import { loadImage } from '@/services/aiShared'
import type { PoseItem } from '@/types/gallery'

const MAX_SIDE = 1024
/** The head is looked for in a small copy; LIBRARY_HEADS uses the same size. */
const SEARCH_HEIGHT = 600
/** Like a pose card. */
const CUT_WIDTH = 900
const SHAPE = 3 / 4

function draw(image: CanvasImageSource, width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)
  return context
}

const pixelsOf = (context: CanvasRenderingContext2D): Pixels => context.getImageData(0, 0, context.canvas.width, context.canvas.height)

function libraryHead(id: string): HeadOval | null {
  const known = LIBRARY_HEADS[id]
  if (!known) return null
  const [x, y, long, short, degrees] = known
  const angle = (degrees * Math.PI) / 180
  return { x, y, long, short, dx: Math.cos(angle), dy: Math.sin(angle) }
}

/** The head of a line drawing, after adultPoseImage() when `pose.adultBody` is set. Null when it cannot be found. */
export async function drawnHead(pose: PoseItem, width: number, height: number): Promise<HeadSpot | null> {
  const drawing = await loadImage(poseImagePath(pose, false))
  const small = pixelsOf(draw(drawing, Math.round((drawing.width / drawing.height) * SEARCH_HEIGHT), SEARCH_HEIGHT))
  const head = libraryHead(pose.id) ?? findHead(small)
  if (!head) return null
  const neck = neckPoint(small, head)
  const scale = pose.adultBody ? headScale(pose) : 1
  const zoom = height / SEARCH_HEIGHT
  const at = (x: number, y: number) => ({ x: x * (width / small.width), y: y * zoom })
  const size = head.long * 2 * scale
  return {
    ...at(neck.x + (head.x - neck.x) * scale, neck.y + (head.y - neck.y) * scale), size: size * zoom,
    hips: at(neck.x + neck.ux * size * 2.5, neck.y + neck.uy * size * 2.5),
    feet: farthest(small, head, size).map(({ x, y }) => at(x, y)),
  }
}

/** The upper part of an outfit picture, as wide as it is. */
export async function outfitPicture(url: string, framing: Framing): Promise<string> {
  if (!cutAs(framing)) return url
  const { width, height } = await loadImage(url)
  return cutPicture(url, { x: 0, y: 0, width, height: height * OUTFIT_PART[shotAs(framing)] }, width)
}

export interface PosePicture {
  url: string
  /** Close-ups: the part to enlarge once the picture is finished, as shares of it. */
  closeUp?: Cut
  /** The person is put into this place afterwards. */
  room?: RoomPaste
  /** Goes to the end of the pose in the prompt. */
  words?: string
}

/** The part of a picture that is shot, and where the close-up is in it. `head` and `within` are measured in the same pixels. */
export function shotCuts(framing: Framing, head: HeadSpot, width: number, height: number, within?: Cut): { wide: Cut; closeUp?: Cut } {
  const size = cutAs(framing)
  const cut = size ? frameCut(size, head, width, height, SHAPE) : within ?? wholeCut(width, height, SHAPE)
  // A person on the floor can be smaller than the picture from the knees up.
  const wide = within && within.height < cut.height ? within : cut
  return { wide, ...(isCloseUp(framing) && { closeUp: closeUpCut(framing, head, wide, SHAPE) }) }
}

/** The pose picture in the shot size of the pose. */
export async function framePicture(url: string, framing: Framing, head: HeadSpot, width: number, height: number): Promise<PosePicture> {
  const { wide, closeUp } = shotCuts(framing, head, width, height)
  return { url: await cutPicture(url, wide, width), closeUp }
}

/** Cuts a part out of a picture and enlarges it. `whole` is the width that `cut` was measured with. */
async function cutPicture(url: string, cut: Cut, whole: number): Promise<string> {
  const image = await loadImage(url)
  const zoom = image.width / whole
  const canvas = document.createElement('canvas')
  canvas.width = CUT_WIDTH
  canvas.height = Math.round((CUT_WIDTH * cut.height) / cut.width)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, cut.x * zoom, cut.y * zoom, cut.width * zoom, cut.height * zoom, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export async function adultPoseImage(pose: PoseItem): Promise<string> {
  const source = poseImagePath(pose)
  // Two people in one drawing: shrinking only one head would look worse than leaving both.
  if (pose.id.startsWith('pair')) return source
  const [image, drawing] = await Promise.all([loadImage(source), loadImage(poseImagePath(pose, false))])
  const small = pixelsOf(draw(drawing, Math.round((drawing.width / drawing.height) * SEARCH_HEIGHT), SEARCH_HEIGHT))
  const head = libraryHead(pose.id) ?? findHead(small)
  if (!head) return source

  const fit = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const width = Math.round(image.width * fit), height = Math.round(image.height * fit)
  const context = draw(image, width, height)
  const zoom = height / SEARCH_HEIGHT
  const neck = neckPoint(small, head)
  const large = { ...head, x: head.x * zoom, y: head.y * zoom, long: head.long * zoom, short: head.short * zoom }
  const lines = pose.useDepth || pose.source === 'custom' ? pixelsOf(context) : withoutHelperLines(pixelsOf(context), large)
  const result = shrinkHead(
    lines,
    large,
    { ...neck, x: neck.x * zoom, y: neck.y * zoom },
    headScale(pose),
  )
  context.putImageData(new ImageData(new Uint8ClampedArray(result.data), width, height), 0, 0)
  // Upright bodies also get a little slimmer, which reads as taller. Lying ones would only get shorter.
  if (Math.abs(neck.uy) < Math.abs(neck.ux) || pose.useDepth) return context.canvas.toDataURL('image/png')
  const slim = draw(context.canvas, width, height)
  slim.fillRect(0, 0, width, height)
  slim.drawImage(context.canvas, (width - width / SLIM) / 2, 0, width / SLIM, height)
  return slim.canvas.toDataURL('image/png')
}

/**
 * The drawing as a camera from above or below would see it: near parts get bigger, far parts smaller. Rough on
 * purpose, the image model redraws it.
 */
export async function bendPose(url: string, camera: 'high' | 'low', strength = 1): Promise<string> {
  const image = await loadImage(url)
  const fit = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const width = Math.round(image.width * fit), height = Math.round(image.height * fit)
  const source = draw(image, width, height)
  const box = figureBox(pixelsOf(source))
  if (!box) return url
  const [near, far] = [1 + 0.33 * strength, 1 - 0.39 * strength]
  const [top, bottom] = camera === 'high' ? [near, far] : [far, near]
  const scaleAt = (part: number) => top + (bottom - top) * part
  // Rows get as much higher as they get wider.
  const bentHeight = box.height * ((top + bottom) / 2)
  const zoom = Math.min((width * 0.92) / (box.width * Math.max(top, bottom)), (height * 0.92) / bentHeight)
  const target = draw(source.canvas, width, height)
  target.fillRect(0, 0, width, height)
  target.imageSmoothingQuality = 'high'
  let y = (height - bentHeight * zoom) / 2
  for (let row = 0; row < box.height; row++) {
    const scale = scaleAt((row + 0.5) / box.height) * zoom
    // Half a pixel more hides the seams between the rows.
    target.drawImage(source.canvas, box.x, box.y + row, box.width, 1, (width - box.width * scale) / 2, y, box.width * scale, scale + 0.5)
    y += scale
  }
  return target.canvas.toDataURL('image/png')
}
