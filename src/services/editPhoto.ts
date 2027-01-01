// The tools of the photo editor that need ComfyUI, and those that work with every pixel of the photo.
import { anglePrompt, COVER, blendPrompt, DETAIL_PROMPT, emptyPrompt, EXTEND_PROMPT, fixPrompt, type FixKind, magicPrompt, OBJECT_SCREEN, placedMagicPrompt, posePrompt, settlePrompt, SHARPEN_PROMPT, type SoftKind, softPrompt } from '@/lib/editPrompts'
import { blendMasked, type Box, cutBox, followColors, maskIn, partBox, pastePart, softBorder } from '@/lib/editPicture'
import { coverOf, type Depths, enclosed, type Ground, type Home, homeOf, readGround } from '@/lib/moveObject'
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
export async function addMagic(config: ApiConfig, url: string, words: string, keep: Mask | null, { front = false, soft, veil = 1 }: { front?: boolean; soft?: SoftKind; veil?: number } = {}): Promise<Blob> {
  const photo = await pixels(url)
  const drawn = await read(await edit(config, await smaller(photo), soft ? softPrompt(words, soft) : magicPrompt(words), true), photo.width, photo.height)
  if (veil < 1) for (let i = 0; i < drawn.data.length; i++) drawn.data[i] = photo.data[i] + (drawn.data[i] - photo.data[i]) * veil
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

// --- Moving things ---------------------------------------------------------------------------------------------

/** Something without its background, cut to its size, and the photo without it. */
export interface Lift { object: Blob; /** The photo without it. */ plate: Blob; home: Home; person: boolean; /** Undefined until the plate was measured. */ ground?: Ground | null; depths?: Depths; /** What was painted to be in front. */ paint?: { data: Uint8Array; width: number; height: number } }

const pasteColor = ({ data, width, height }: Pixels, mask: Mask): Pixels => {
  const out = new Uint8ClampedArray(data), cover = resizeMask(mask, width, height).data
  for (let i = 0; i < cover.length; i++) if (cover[i] > 0.15) for (let k = 0; k < 3; k++) out[i * 4 + k] = COVER[k]
  return { data: out, width, height }
}
const wider = (mask: Mask, share: number): Mask => blurMask({ ...mask, data: Float32Array.from(mask.data, (v) => (v > 0.2 ? 1 : 0)) }, Math.max(mask.width, mask.height) * share)

/** The precise outline of what was painted roughly. */
async function outlineIn(config: ApiConfig, photo: Pixels, paint: Mask): Promise<Mask> {
  const { width, height } = photo, painted = wider(enclosed(paint), 0.025), found = homeOf({ ...painted, data: painted.data.map((v) => (v > 0.1 ? 1 : 0)) })
  if (!found) throw new Error('Nothing painted')
  const x = Math.floor(found.x * width), y = Math.floor(found.y * height)
  const box = { x, y, width: Math.min(width - x, Math.ceil(found.width * width)), height: Math.min(height - y, Math.ceil(found.height * height)) }
  const part = cutBox(photo, box), small = await smaller(part), screen = screenFor(small)
  const answer = readScreen(await read(await edit(config, small, OBJECT_SCREEN(SCREEN_NAMES[screen]))), screen)
  const inside = maskIn(painted, box, width, height).data, exact = answer && resizeMask(answer, box.width, box.height).data
  const data = new Float32Array(width * height)
  // Without a clear answer the painted shape itself is taken.
  const shape = exact ? inside : maskIn(wider(paint, 0.008), box, width, height).data
  for (let i = 0; i < inside.length; i++) data[(Math.floor(i / box.width) + y) * width + (i % box.width) + x] = Math.min(1, shape[i] * 3) * (exact ? exact[i] : 1)
  return { data, width, height }
}

/** How far its shadow is looked for, as a share of its height. */
const SHADE = 0.45
/** Takes the person or what was painted out of the photo and draws the place behind it. */
export async function liftOut(config: ApiConfig, url: string, what: { person: Mask } | { paint: Mask }): Promise<Lift> {
  const photo = await pixels(url), { width, height } = photo, person = 'person' in what
  const mask = person ? resizeMask(what.person, width, height) : await outlineIn(config, photo, what.paint), home = homeOf(mask)
  if (!home) throw new Error('No object found')
  const sent = await smaller(photo), hidden = blurMask(coverOf(resizeMask(mask, sent.width, sent.height), person ? 0.03 : 0.015), 2)
  const drawn = await read(await edit(config, pasteColor(sent, hidden), emptyPrompt(person)), sent.width, sent.height)
  const around = wider(hidden, 0.02).data, fresh = followColors(drawn, sent, Uint8Array.from(around, (v) => (v < 0.02 ? 1 : 0)))
  // The photo stays, except where the thing was and where its shadow disappeared next to it.
  const changed = new Float32Array(around.length)
  for (let i = 0; i < changed.length; i++) changed[i] = Math.hypot(...[0, 1, 2].map((k) => fresh.data[i * 4 + k] - sent.data[i * 4 + k]))
  const calm = blurMask({ data: changed, width: sent.width, height: sent.height }, Math.max(sent.width, sent.height) * 0.006).data
  const reach = blurMask({ ...hidden, data: Float32Array.from(hidden.data, (v) => (v > 0.15 ? 1 : 0)) }, home.height * sent.height * SHADE).data
  const take = blurMask({ data: Float32Array.from(calm, (v, i) => (hidden.data[i] > 0.1 || (v > 9 && reach[i] > 0.01) ? 1 : 0)), width: sent.width, height: sent.height }, Math.max(sent.width, sent.height) * 0.004)
  const plate = blendMasked(photo, await sized(fresh, width, height), { ...take, data: take.data.map((v, i) => Math.max(Math.min(1, v * 1.6), hidden.data[i] > 0.1 ? 1 : 0)) })
  const own = cleanEdge(photo, mask.data)
  for (let i = 0; i < mask.data.length; i++) own[i * 4 + 3] = mask.data[i] * 255
  const box = { x: Math.round(home.x * width), y: Math.round(home.y * height), width: Math.round(home.width * width), height: Math.round(home.height * height) }
  return { object: await toPng(cutBox({ data: own, width, height }, box)), plate: await toPhoto(plate), home, person }
}

/** Floor and distances of the place, to know what is nearer. */
export async function measurePlate(config: ApiConfig, plate: string): Promise<{ ground: Ground | null; depths: Depths }> {
  const photo = await pixels(plate, SENT)
  return readGround(await readScene(config, await uploadToComfy(config, toUrl(photo), 'studio_move')), photo.width, photo.height)
}

/** `montage` shows it in its new place, `cover` where it is visible. It keeps its pixels and gets the light and a shadow. */
export async function settleObject(config: ApiConfig, montage: Pixels, cover: Mask, person: boolean, words: string): Promise<Blob> {
  const { width, height } = montage, home = homeOf(cover)
  if (!home) return toPhoto(montage)
  const drawn = await read(await edit(config, await smaller(montage), settlePrompt(person, words), true), width, height)
  const scale = Math.min(1, 512 / Math.max(width, height)), [w, h] = [Math.round(width * scale), Math.round(height * scale)]
  const near = blurMask(wider(resizeMask(cover, w, h), 0.01), Math.max(home.width * w, home.height * h) * 0.22), full = resizeMask(near, width, height).data
  const fresh = followColors(drawn, montage, Uint8Array.from(full, (v) => (v < 0.02 ? 1 : 0)))
  const lit = restorePerson(montage, fresh, cover, 0.6)
  return toPhoto(blendMasked(montage, lit, { width, height, data: Float32Array.from(full, (v, i) => Math.max(cover.data[i], Math.min(1, v * 6))) }))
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

/** Larger than a usual shot, and it still fits into 6 GB of graphics memory. */
const DETAIL_MEGAPIXELS = 1.8
/** The whole photo once more, larger and sharper. */
export async function addDetail(config: ApiConfig, url: string): Promise<Blob> {
  const photo = await pixels(url)
  const drawn = await read(await edit(config, photo, DETAIL_PROMPT, false, DETAIL_MEGAPIXELS))
  // A photo that was larger keeps its size.
  const { width, height } = photo.width > drawn.width ? photo : drawn
  const [sharp, before] = await Promise.all([drawn, photo].map((picture) => (picture.width === width && picture.height === height ? picture : sized(picture, width, height))))
  return toPhoto(followColors(sharp, before, new Uint8Array(width * height).fill(1)))
}
