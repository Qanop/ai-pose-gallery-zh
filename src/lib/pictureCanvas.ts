import type { Pixels } from '@/lib/roomCamera'
import type { Mask } from '@/lib/swapPicture'

const make = (width: number, height: number) => { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas }

export function toCanvas({ data, width, height }: Pixels): HTMLCanvasElement {
  const canvas = make(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas
}
export const fromCanvas = (canvas: HTMLCanvasElement): Pixels => canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)

/** The mask as transparency. */
export function maskCanvas({ data, width, height }: Mask): HTMLCanvasElement {
  const canvas = make(width, height), image = canvas.getContext('2d')!.createImageData(width, height)
  for (let i = 0; i < data.length; i++) { image.data.fill(255, i * 4, i * 4 + 3); image.data[i * 4 + 3] = data[i] * 255 }
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas
}
export const invertMask = (mask: Mask): Mask => ({ ...mask, data: mask.data.map((v) => 1 - v) })

/** Middle and width as shares of the picture. */
export interface Placed { x: number; y: number; size: number; angle: number; flip: boolean; behind: boolean; alpha: number }
export function placeObject(photo: HTMLCanvasElement, object: HTMLCanvasElement | ImageBitmap, person: HTMLCanvasElement | null, { x, y, size, angle, flip, behind, alpha }: Placed): { montage: HTMLCanvasElement; cover: Mask } {
  const { width, height } = photo, layer = make(width, height), pen = layer.getContext('2d', { willReadFrequently: true })!
  const w = size * Math.max(width, height) * Math.sqrt(object.width / object.height), h = (w * object.height) / object.width
  pen.imageSmoothingQuality = 'high'
  pen.globalAlpha = alpha
  pen.translate(x * width, y * height); pen.rotate((angle * Math.PI) / 180); pen.scale(flip ? -1 : 1, 1)
  pen.drawImage(object, -w / 2, -h / 2, w, h)
  pen.resetTransform(); pen.globalAlpha = 1
  if (behind && person) { pen.globalCompositeOperation = 'destination-out'; pen.drawImage(person, 0, 0, width, height) }
  const montage = make(width, height), to = montage.getContext('2d')!
  to.drawImage(photo, 0, 0); to.drawImage(layer, 0, 0)
  const { data } = pen.getImageData(0, 0, width, height)
  return { montage, cover: { data: Float32Array.from({ length: width * height }, (_, i) => data[i * 4 + 3] / 255), width, height } }
}
