// The tools of the photo editor that need ComfyUI, and those that work with every pixel of the photo.
import { anglePrompt, COVER, blendPrompt, EXTEND_PROMPT, fixPrompt, type FixKind, magicPrompt, OBJECT_SCREEN, placedMagicPrompt, posePrompt, SHARPEN_PROMPT } from '@/lib/editPrompts'
import { blendMasked, type Box, cutBox, followColors, maskIn, partBox, pastePart, softBorder } from '@/lib/editPicture'
import { surfaceWorkflow } from '@/lib/lightSetup'
import { ROOM_LOADER } from '@/lib/room'
import { fillGaps, type Pixels } from '@/lib/roomCamera'
import { isOutdoors, lensFrame, photoScene, type PhotoScene, type ShootAngle, viewPhoto } from '@/lib/shootAngle'
import { blurMask, cleanEdge, type Mask, readScreen, resizeMask, restorePerson, SCREEN_NAMES, screenFor } from '@/lib/swapPicture'
import { blobToDataUrl } from '@/services/aiGenerator'
import { comfyFile, hasComfyModel, pixels, readScene, remember, runComfyWorkflow, toUrl, uploadToComfy } from '@/services/comfyBody'
import { edit, sized, toPhoto } from '@/services/swapPlace'
import type { ApiConfig } from '@/types/gallery'

/** The model works at one megapixel; a little more keeps its input sharp. */
const SENT = 1536
const smaller = async (picture: Pixels) => {
  const scale = Math.min(1, SENT / Math.max(picture.width, picture.height))
  return scale === 1 ? picture : sized(picture, Math.round(picture.width * scale), Math.round(picture.height * scale))
}
const read = async (blob: Blob, width?: number, height?: number): Promise<Pixels> => {
  const picture = await pixels(await blobToDataUrl(blob))
  return width && height ? sized(picture, width, height) : picture
}
const whole = ({ width, height }: Pixels): Box => ({ x: 0, y: 0, width, height })

/** Changes the brushed area, or the whole photo without one. `keep` then brings the person back from the photo. */
export async function fixPhoto(config: ApiConfig, url: string, kind: Exclude<FixKind, 'back'>, words: string, brush: Mask | null, keep: Mask | null): Promise<Blob> {
  const photo = await pixels(url)
  const mask = brush && softBorder(brush), box = mask && partBox(mask, photo.width, photo.height)
  if (!mask || !box) {
    const drawn = await read(await edit(config, await smaller(photo), fixPrompt(kind, words, false), true), photo.width, photo.height)
    return toPhoto(keep ? restorePerson(photo, drawn, keep, 0.8) : drawn)
  }
  const part = cutBox(photo, box)
  if (kind === 'remove') {
    const cover = maskIn(mask, box, photo.width, photo.height).data
    for (let i = 0; i < cover.length; i++) for (let k = 0; k < 3; k++) part.data[i * 4 + k] += (COVER[k] - part.data[i * 4 + k]) * cover[i]
  }
  const drawn = await read(await edit(config, await smaller(part), fixPrompt(kind, words, true), true), box.width, box.height)
  return toPhoto(pastePart(photo, drawn, box, mask))
}

/** Grass before the lens covers the legs, so there the drawing stays. */
const withoutFeet = ({ data, width, height }: Mask): Mask => ({ data: data.map((v, i) => v * Math.min(1, Math.max(0, (0.8 - Math.floor(i / width) / height) / 0.15))), width, height })

/** Wings, flames, a magic circle: drawn around the person, who comes back from the photo in the light of the effect. */
export async function addMagic(config: ApiConfig, url: string, words: string, keep: Mask | null, front = false): Promise<Blob> {
  const photo = await pixels(url)
  const drawn = await read(await edit(config, await smaller(photo), magicPrompt(words), true), photo.width, photo.height)
  return toPhoto(keep ? restorePerson(photo, drawn, front ? withoutFeet(keep) : keep, 0.9) : drawn)
}

/** How far flames and light may reach beyond the paint, as a share of the long side. */
const REACH = 0.05
/** The effect only where it was painted. With `keep` the person stays in front of it. */
export async function placeMagic(config: ApiConfig, url: string, words: string, where: Mask, keep: Mask | null): Promise<Blob> {
  const photo = await pixels(url), { width, height } = photo
  const paint = resizeMask(where, width, height), person = keep && resizeMask(keep, width, height)
  const marked = { data: new Uint8ClampedArray(photo.data), width, height }
  for (let i = 0; i < width * height; i++) if (paint.data[i] > 0.5 && !(person && person.data[i] > 0.4)) for (let k = 0; k < 3; k++) marked.data[i * 4 + k] = COVER[k]
  const drawn = await read(await edit(config, await smaller(marked), placedMagicPrompt(words), true), width, height)
  const wide = blurMask(paint, Math.max(width, height) * REACH)
  const stays = { width, height, data: wide.data.map((v, i) => Math.max(1 - Math.min(1, v * 5), person ? person.data[i] : 0)) }
  return toPhoto(restorePerson(photo, drawn, stays, 0.9))
}

/** The person is drawn again here, so the result needs a look at face and hands. */
export const correctPose = async (config: ApiConfig, url: string, words: string): Promise<Blob> => edit(config, await smaller(await pixels(url)), posePrompt(words))

/** The older photo comes back where the brush was. */
export async function bringBack(url: string, original: string, brush: Mask): Promise<Blob> {
  const photo = await pixels(url)
  return toPhoto(blendMasked(photo, await sized(await pixels(original), photo.width, photo.height), softBorder(brush)))
}

// --- Light -----------------------------------------------------------------------------------------------------

export const canReadSurfaces = (config: ApiConfig) => hasComfyModel(config, ROOM_LOADER)
/** The direction of every surface as a picture. */
export async function readSurfaces(config: ApiConfig, url: string): Promise<Blob> {
  const image = await uploadToComfy(config, toUrl(await smaller(await pixels(url))), 'studio_light')
  const file = (await runComfyWorkflow(config, surfaceWorkflow(image, ROOM_LOADER))).surfaces?.images?.[0]
  if (!file) throw new Error('[ComfyUI] no image')
  return comfyFile(config, file)
}

// --- Objects ---------------------------------------------------------------------------------------------------

const toPng = ({ data, width, height }: Pixels) => {
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas.convertToBlob({ type: 'image/png' })
}

/** An object without its background, cut to its size. A picture that is see-through already stays as it is. */
export async function cutObject(config: ApiConfig, url: string): Promise<Blob> {
  const picture = await smaller(await pixels(url))
  let clear = 0
  for (let i = 3; i < picture.data.length; i += 4) if (picture.data[i] < 20) clear++
  let mask: Mask | null = null
  if (clear > picture.data.length / 4 * 0.03) mask = { data: Float32Array.from({ length: picture.data.length / 4 }, (_, i) => picture.data[i * 4 + 3] / 255), width: picture.width, height: picture.height }
  else {
    const screen = screenFor(picture)
    mask = readScreen(await read(await edit(config, picture, OBJECT_SCREEN(SCREEN_NAMES[screen]))), screen)
    if (!mask) throw new Error('No object found')
    mask = resizeMask(mask, picture.width, picture.height)
  }
  const data = cleanEdge(picture, mask.data)
  for (let i = 0; i < mask.data.length; i++) data[i * 4 + 3] = mask.data[i] * 255
  let [left, top, right, bottom] = [picture.width, picture.height, 0, 0]
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i] > 0.1) { const x = i % picture.width, y = Math.floor(i / picture.width); left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  return toPng(cutBox({ width: picture.width, height: picture.height, data }, { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }))
}

/** How far around an object its shadow and its light may change the photo, as a share of the long side. */
const SHADOW = 0.03
/** `montage` is the photo with the object on it, `object` where it is. The person is only touched when the object is in front of them. */
export async function blendObject(config: ApiConfig, montage: Pixels, object: Mask, words: string, keep: Mask | null): Promise<Blob> {
  const wide = blurMask({ ...object, data: Float32Array.from(object.data, (v) => (v > 0.1 ? 1 : 0)) }, Math.max(object.width, object.height) * SHADOW)
  const mask: Mask = { ...wide, data: wide.data.map((v) => Math.min(1, v * 2.4)) }
  if (keep) { const person = resizeMask(keep, mask.width, mask.height).data; for (let i = 0; i < person.length; i++) mask.data[i] *= 1 - person[i] }
  const box = partBox(mask, montage.width, montage.height) ?? whole(montage)
  const drawn = await read(await edit(config, await smaller(cutBox(montage, box)), blendPrompt(words)), box.width, box.height)
  return toPhoto(pastePart(montage, drawn, box, mask))
}

// --- Frame -----------------------------------------------------------------------------------------------------

/** `frame` in pixels of the photo. Where it is larger than the photo, the model continues the picture. */
export async function reframe(config: ApiConfig, url: string, frame: Box): Promise<Blob> {
  const photo = await pixels(url)
  const width = Math.round(frame.width), height = Math.round(frame.height), [dx, dy] = [Math.round(frame.x), Math.round(frame.y)]
  const data = new Uint8ClampedArray(width * height * 4), known = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [px, py] = [x + dx, y + dy]
    if (px < 0 || py < 0 || px >= photo.width || py >= photo.height) continue
    const at = (py * photo.width + px) * 4, i = y * width + x
    for (let k = 0; k < 4; k++) data[i * 4 + k] = photo.data[at + k]
    known[i] = 1
  }
  const picture = { data, width, height }
  if (known.every(Boolean)) return toPhoto(picture)
  const drawn = await read(await edit(config, await smaller(fillGaps(picture, known)), EXTEND_PROMPT), width, height)
  // The photo itself stays; only a narrow border is mixed.
  const inside = blurMask({ data: Float32Array.from(known), width, height }, Math.max(width, height) * 0.012).data
  const keep = { data: Float32Array.from(known, (v, i) => (v ? Math.min(1, Math.max(0, inside[i] * 2 - 1)) : 0)), width, height }
  return toPhoto(blendMasked(followColors(drawn, picture, known), picture, keep))
}

const scenes = new Map<string, Promise<PhotoScene>>()
/** The photo as a space to move the camera in. `name` is the one its surfaces are saved under. */
export const readPhotoScene = (config: ApiConfig, name: string, url: string, person: Mask | null): Promise<PhotoScene> => remember(scenes, `${name}|${person ? 1 : 0}`, async () => {
  const photo = await pixels(url, SENT)
  const scene = photoScene(await readScene(config, await uploadToComfy(config, toUrl(photo), 'studio_view')), person, photo)
  if (!scene) throw new Error('No geometry found')
  return scene
})

/** Drawn from `view`, in its colors: the model likes to make gray weather sunny. */
async function drawnFrom(config: ApiConfig, view: Pixels, prompt: string): Promise<Blob> {
  const drawn = await read(await edit(config, view, prompt), view.width, view.height)
  return toPhoto(followColors(drawn, view, new Uint8Array(view.width * view.height).fill(1)))
}

/** Smaller cuts are too soft for a large picture. */
const SHARP = 1000
/** The photo from another place or with another lens. `detail` lets the model sharpen a small cut. */
export async function changeAngle(config: ApiConfig, url: string, scene: PhotoScene, angle: ShootAngle, detail: boolean): Promise<Blob> {
  const photo = await pixels(url), frame = lensFrame(scene.space, angle, photo.width, photo.height)
  if (!frame) return drawnFrom(config, viewPhoto(scene, await smaller(photo), angle, scene.size), anglePrompt(isOutdoors(scene)))
  const blob = await reframe(config, url, frame), scale = SENT / Math.max(frame.width, frame.height)
  if (!detail || Math.max(frame.width, frame.height) >= SHARP) return blob
  return drawnFrom(config, await read(blob, Math.round(frame.width * scale), Math.round(frame.height * scale)), SHARPEN_PROMPT)
}
