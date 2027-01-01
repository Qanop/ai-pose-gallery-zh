// Puts the person of a photo into another place with ComfyUI. FLUX.2 klein cuts the person out and draws the place around
// them, MoGe finds the camera of the photo. The person in the result comes from the photo itself.
import { lorasFor, withLoras, withLoraWords } from '@/lib/loras'
import type { SceneItem } from '@/lib/photoshoot'
import { measureRoom, ROOM_LOADER, type RoomMesh, type RoomSpace } from '@/lib/room'
import { fillGaps, knownPixels, type Pixels, redrawRoom } from '@/lib/roomCamera'
import { adjustCamera, photoView, type PhotoView, swapCamera } from '@/lib/swapCamera'
import { blurMask, type Mask, montage, readScreen, resizeMask, restorePerson, sameShape, screenFor } from '@/lib/swapPicture'
import { coverPlace, isCropped, SAME_PERSON, screenPrompt, type SwapPlan, swapPrompt, type SwapStart, swapStarts } from '@/lib/swapPlan'
import { encoderFor, withEncoder } from '@/lib/textEncoder'
import { blobToDataUrl } from '@/services/aiGenerator'
import { FLUX2_KLEIN_SINGLE_IMAGE } from '@/services/aiShared'
import { comfyFile, hasComfyModel, pixels, readScene, remember, runComfyWorkflow, toUrl, uploadToComfy } from '@/services/comfyBody'
import type { ApiConfig } from '@/types/gallery'

const { unet_name: MODEL } = FLUX2_KLEIN_SINGLE_IMAGE.workflow['4'].inputs as { unet_name: string }
export const canSwapPlaces = (config: ApiConfig) => hasComfyModel(config, { node: 'UNETLoader', input: 'unet_name', file: MODEL })
const canMeasure = (config: ApiConfig) => hasComfyModel(config, ROOM_LOADER)

/** The models see about one megapixel, so more is only a longer upload. */
const SENT = 1600

export const KLEIN = JSON.stringify(FLUX2_KLEIN_SINGLE_IMAGE.workflow)

/** One picture and one instruction in, one picture out. `styled` uses the LoRAs and the text encoder that were chosen for this model. `megapixels` is the size it is drawn in. */
export async function edit(config: ApiConfig, picture: Pixels, prompt: string, styled = false, megapixels?: number): Promise<Blob> {
  const image = await uploadToComfy(config, toUrl(picture), 'studio_swap')
  const loras = styled ? lorasFor(KLEIN, config.comfyuiParams.loras) : []
  const { defaults } = FLUX2_KLEIN_SINGLE_IMAGE
  const encoder = styled ? encoderFor(KLEIN, config.comfyuiParams.encoders) : ''
  const workflow = JSON.parse(withEncoder(withLoras(KLEIN, loras), encoder))
  workflow[defaults.poseNodeId].inputs.image = image
  workflow[defaults.promptNodeId].inputs.text = withLoraWords(prompt, loras)
  if (megapixels) workflow[`${defaults.poseNodeId}1`].inputs.megapixels = megapixels
  workflow['45'].inputs.noise_seed = Math.floor(Math.random() * 2 ** 48)
  const outputs = await runComfyWorkflow(config, workflow)
  const file = Object.values(outputs).flatMap((output) => output?.images ?? [])[0]
  if (!file) throw new Error('[ComfyUI] no image')
  return comfyFile(config, file)
}

// --- The photo -------------------------------------------------------------------------------------------------

export interface CutPhoto {
  mask: Mask
  /** Null without MoGe. */
  view: PhotoView | null
}

/** Finds the person and the camera. Null when nobody is in the photo. */
export async function cutPhoto(config: ApiConfig, url: string): Promise<CutPhoto | null> {
  const photo = await pixels(url, SENT)
  const first = screenFor(photo)
  let mask: Mask | null = null
  // The other color helps when the first one did not come out plain.
  for (const screen of [first, first === 'green' ? 'magenta' as const : 'green' as const]) {
    mask = readScreen(await pixels(await blobToDataUrl(await edit(config, photo, screenPrompt(screen)))), screen)
    if (mask) break
  }
  if (!mask) return null
  if (!(await canMeasure(config))) return { mask, view: null }
  const mesh = await readScene(config, await uploadToComfy(config, toUrl(photo), 'studio_swap')).catch(() => null)
  return { mask, view: mesh && photoView(mesh, mask) }
}

// --- The place -------------------------------------------------------------------------------------------------

export interface MeasuredPlace { picture: Pixels; mesh?: RoomMesh; space?: RoomSpace }
const places = new Map<string, Promise<MeasuredPlace>>()

/** The surfaces of a background. Without MoGe, or without a floor, only its picture. */
export const measurePlace = (config: ApiConfig, { id, url, space }: SceneItem): Promise<MeasuredPlace> =>
  remember(places, `${config.providers.comfyui.baseUrl}|${id}|${url.length}`, async () => {
    const picture = await pixels(url, 2048)
    if (!(await canMeasure(config))) return { picture }
    const mesh = await readScene(config, await uploadToComfy(config, url, 'studio_scene'))
    // The measurement in the library belongs to the picture in its own size.
    const found = space ?? measureRoom(mesh.positions, picture.width, picture.height)
    return found ? { picture, mesh, space: found } : { picture }
  })

/** What the camera of the photo sees of the place, with soft colors where the picture of it shows nothing. */
export function viewPlace({ picture, mesh, space }: MeasuredPlace, view: PhotoView | null, { adjust }: Extract<SwapPlan, { from: 'scene' }>, width: number, height: number): Pixels {
  if (!mesh || !space || !view) return coverPlace(picture, width, height, adjust)
  const seen = redrawRoom(mesh, picture, space, adjustCamera(swapCamera(space, view), view.person, adjust), width, height)
  return fillGaps(seen, knownPixels(seen, Math.max(1, Math.round(width / 300))))
}

/** The old place without the person and without details, so the old weather and mess do not come back. */
function softPlace(photo: Pixels, mask: Mask): Pixels {
  const { width, height } = photo
  const near = blurMask(resizeMask(mask, width, height), 3).data
  const full = fillGaps(photo, Uint8Array.from(near, (v) => (v < 0.03 ? 1 : 0)))
  const data = new Uint8ClampedArray(full.data.length).fill(255)
  for (let k = 0; k < 3; k++) {
    const soft = blurMask({ data: Float32Array.from({ length: width * height }, (_, i) => full.data[i * 4 + k]), width, height }, 3).data
    for (let i = 0; i < soft.length; i++) data[i * 4 + k] = soft[i]
  }
  return { data, width, height }
}

const GRAY = [128, 128, 128] as const
export const sized = async (picture: Pixels, width: number, height: number) => {
  const image = new OffscreenCanvas(picture.width, picture.height)
  image.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(picture.data), picture.width, picture.height), 0, 0)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
}

export interface Swapped {
  /** As drawn by the model, with a drawn person. */
  drawn: Blob
  /** How well the drawn person lies under the one of the photo, up to 1. */
  same: number
}

export async function swapPlace(config: ApiConfig, photo: { url: string; cut: CutPhoto }, plan: SwapPlan, scene?: SceneItem): Promise<Swapped> {
  const { mask, view } = photo.cut
  const [picture, small] = await Promise.all([pixels(photo.url, SENT), pixels(photo.url, 440)])
  const { width, height } = picture
  let behind: Pixels | undefined
  if (plan.from === 'scene') {
    if (!scene) throw new Error('No scene')
    const w = 880, h = Math.round((w * height) / width)
    behind = await sized(viewPlace(await measurePlace(config, scene), view, plan, w, h), width, height)
  } else if (plan.from === 'same') behind = await sized(softPlace(small, mask), width, height)
  const canvas = (start: SwapStart) => (start === 'photo' ? picture : montage(picture, mask, start === 'gray' ? GRAY : behind!))
  let best: Swapped | undefined
  for (const start of swapStarts(plan, isCropped(mask))) {
    const drawn = await edit(config, canvas(start), swapPrompt(plan, start), true)
    const same = sameShape(small, await pixels(await blobToDataUrl(drawn), 440), mask)
    if (!best || same > best.same) best = { drawn, same }
    if (best.same >= SAME_PERSON) break
  }
  return best!
}

// --- The result ------------------------------------------------------------------------------------------------

/** The finished picture: the person of the photo in the drawn place. `light` from 0 to 100 is how much of its light they take over. */
export async function finishSwap(photoUrl: string, drawnUrl: string, mask: Mask, light: number, maxSide?: number): Promise<Blob> {
  const photo = await pixels(photoUrl, maxSide)
  const drawn = await sized(await pixels(drawnUrl), photo.width, photo.height)
  const { data, width, height } = restorePerson(photo, drawn, mask, light / 100)
  return toPhoto({ data, width, height })
}

/** Edits follow each other, so hardly anything may be lost. */
export function toPhoto({ data, width, height }: Pixels): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.97 })
}
