// Photos in the editor with all their steps. Work goes on when the page changes.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { t } from '@/i18n'
import { type EditPhoto, type EditStep, type StepKind, stepOf, unused, withoutStep, withStep } from '@/lib/editSteps'
import { idbDelete, idbRead, idbWrite } from '@/lib/idbStorage'
import { toast } from '@/lib/notifications'
import type { Spot } from '@/lib/moveObject'
import type { SceneItem } from '@/lib/photoshoot'
import type { PhotoView } from '@/lib/swapCamera'
import type { Mask } from '@/lib/swapPicture'
import { type Adjust, NO_ADJUST, type SwapPlan } from '@/lib/swapPlan'
import type { Lift } from '@/services/editPhoto'
import type { CutPhoto } from '@/services/swapPlace'
import type { ApiConfig } from '@/types/gallery'
import { createPersistedStore } from './persistedStore'
import { track } from './spaceWork'

export type Tool = 'place' | 'fix' | 'light' | 'effects' | 'object' | 'adjust' | 'pose' | 'angle' | 'frame' | 'move'
export interface PlaceChoice {
  from: SwapPlan['from']
  sceneId?: string
  adjust: Adjust
  idea?: string
  /** A place in own words. */
  words: string
  /** What is different in the same place, or in a background. */
  changes: string[]
  extra: string
}
export interface EditorState extends PlaceChoice { photos: EditPhoto[]; active?: string; tool: Tool; /** A gray stage, for judging colors. */ plain?: boolean; /** Nobody was found in these outlines. */ nobody: string[] }

const editor = createPersistedStore<EditorState>('pose_atlas_editor_v1', { photos: [], tool: 'place', nobody: [], from: 'scene', adjust: NO_ADJUST, words: '', changes: [], extra: '' })
export const useEditor = editor.use
export const updateEditor = (change: (state: EditorState) => EditorState) => editor.update(change).catch(() => { toast.error(t('写真会话保存失败，请检查浏览器存储空间')) })
export const patchEditor = (change: Partial<EditorState>) => updateEditor((state) => ({ ...state, ...change }))
const patchPhoto = (id: string, change: (photo: EditPhoto) => EditPhoto) => updateEditor((state) => ({ ...state, photos: state.photos.map((photo) => (photo.id === id ? change(photo) : photo)) }))
export const activePhoto = (state: EditorState) => state.photos.find(({ id }) => id === state.active) ?? state.photos[0]
export const openStep = (photoId: string, stepId: string) => patchPhoto(photoId, (photo) => ({ ...photo, current: stepId }))

export const editFile = { image: (step: string) => `edit_image_${step}`, thumb: (step: string) => `edit_thumb_${step}`, drawn: (step: string) => `edit_drawn_${step}`, cut: (name: string) => `edit_cut_${name}`, surfaces: (name: string) => `edit_surfaces_${name}`, lift: (name: string) => `edit_lift_${name}` }
export const editWork = { cut: (name: string) => `edit:cut:${name}`, surfaces: (name: string) => `edit:surfaces:${name}`, tune: (step: string) => `edit:tune:${step}`, lift: (step: string) => `edit:lift:${step}`, ground: (name: string) => `edit:ground:${name}` }

/** A saved picture. `version` reads it again after it changed. */
export function useEditImage(key: string | undefined, version = 0): string {
  const [image, setImage] = useState<{ key: string; url: string }>()
  useEffect(() => {
    let made = '', current = true
    if (key) void idbRead<Blob>(key).then((blob) => { if (current && blob) { made = URL.createObjectURL(blob); setImage({ key, url: made }) } }).catch(() => {})
    // The next picture is on the screen before this address becomes invalid.
    return () => { current = false; if (made) setTimeout(() => URL.revokeObjectURL(made), 2000) }
  }, [key, version])
  return image && image.key === key ? image.url : ''
}

export async function withFile<T>(key: string, work: (url: string) => Promise<T>): Promise<T> {
  const blob = await idbRead<Blob>(key)
  if (!blob) throw new Error(t('图片读取失败'))
  return withUrl(blob, work)
}
async function withUrl<T>(blob: Blob, work: (url: string) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(blob)
  try { return await work(url) } finally { URL.revokeObjectURL(url) }
}

const THUMB = 280
async function saveImage(id: string, blob: Blob): Promise<{ width: number; height: number }> {
  const image = await createImageBitmap(blob)
  const { width, height } = image, scale = Math.min(1, THUMB / Math.min(width, height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  await idbWrite(editFile.image(id), blob)
  await idbWrite(editFile.thumb(id), await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }))
  return { width, height }
}

// --- Photos and steps ------------------------------------------------------------------------------------------

export async function addPhoto(config: ApiConfig, name: string, blob: Blob): Promise<string> {
  const id = crypto.randomUUID()
  const size = await saveImage(id, blob)
  const photo: EditPhoto = { id, name, current: id, steps: [{ id, kind: 'photo', name: t('原照片'), ...size, cut: id, surfaces: id, version: 0 }] }
  await updateEditor((state) => ({ ...state, photos: [photo, ...state.photos], active: id, adjust: NO_ADJUST }))
  const { canSwapPlaces } = await import('@/services/swapPlace')
  if (await canSwapPlaces(config)) void findPerson(config, photo.steps[0])
  return id
}

export const addFromUrl = async (config: ApiConfig, name: string, url: string) => { await addPhoto(config, name, await fetch(url).then((response) => response.blob())) }

/** Files that were dropped, pasted or chosen anywhere in the editor. */
export async function addFiles(config: ApiConfig, files: File[]): Promise<void> {
  const images = files.filter((file) => file.type.startsWith('image/'))
  if (!images.length) { if (files.length) toast.error(t('这不是图片文件。')); return }
  const { fileToDataUrl } = await import('@/services/aiShared'), { photoName } = await import('@/lib/poseDescription')
  for (const file of images) {
    try { await addFromUrl(config, photoName(file.name) || t('照片'), await fileToDataUrl(file, 3072, 'image/jpeg')) } catch { toast.error(t('图片读取失败')) }
  }
}

/** One step as a photo of its own, so two versions can go different ways. */
export async function stepAsPhoto(config: ApiConfig, photo: EditPhoto, step: EditStep) {
  const blob = await idbRead<Blob>(editFile.image(step.id))
  if (!blob) { toast.error(t('图片读取失败')); return }
  await addPhoto(config, photo.name, blob)
}

interface NewStep { kind: StepKind; name: string; blob: Blob; /** The person is not where they were. */ moved?: boolean; /** The surfaces around the person are others. */ rebuilt?: boolean; place?: EditStep['place']; drawn?: Blob; lift?: string; spot?: Spot }
export async function addStep(photoId: string, from: EditStep, { kind, name, blob, moved, rebuilt, place, drawn, lift, spot }: NewStep): Promise<void> {
  const id = crypto.randomUUID()
  const size = await saveImage(id, blob)
  if (drawn) await idbWrite(editFile.drawn(id), drawn)
  await patchPhoto(photoId, (photo) => withStep(photo, { id, kind, name, ...size, from: from.id, cut: moved ? id : from.cut, surfaces: moved || rebuilt ? id : from.surfaces, place, lift, spot, version: 0 }))
}

const filesOf = ({ id }: EditStep) => [editFile.image(id), editFile.thumb(id), editFile.drawn(id)]
const sharedFiles = (before: EditPhoto, after?: EditPhoto) => [...unused(before, after, 'cut').map(editFile.cut), ...unused(before, after, 'surfaces').map(editFile.surfaces), ...unused(before, after, 'lift').map(editFile.lift)]

export async function removePhoto(id: string) {
  const photo = editor.get().photos.find((item) => item.id === id)
  if (!photo) return
  await updateEditor((state) => ({ ...state, photos: state.photos.filter((item) => item.id !== id), ...(state.active === id && { active: undefined, adjust: NO_ADJUST }) }))
  await idbDelete([...photo.steps.flatMap(filesOf), ...sharedFiles(photo)]).catch(() => {})
}
export async function removeStep(photoId: string, id: string) {
  const before = editor.get().photos.find((item) => item.id === photoId)
  const step = before?.steps.find((item) => item.id === id)
  if (!before || !step) return
  const after = withoutStep(before, id)
  if (after === before) return
  await patchPhoto(photoId, () => after)
  await idbDelete([...filesOf(step), ...sharedFiles(before, after)]).catch(() => {})
}

// --- Person and surfaces ---------------------------------------------------------------------------------------

interface SavedCut { data: Uint8Array; width: number; height: number; view: PhotoView | null }
export async function readCut(name: string): Promise<CutPhoto | null> {
  const saved = await idbRead<SavedCut>(editFile.cut(name))
  return saved ? { mask: { data: Float32Array.from(saved.data, (v) => v / 255), width: saved.width, height: saved.height }, view: saved.view } : null
}

const running = new Map<string, Promise<unknown>>()
function once<T>(key: string, work: () => Promise<T>): Promise<T> {
  const known = running.get(key) as Promise<T> | undefined
  if (known) return known
  const made = work().finally(() => running.delete(key))
  running.set(key, made)
  return made
}

/** Null when nobody is in the photo. */
const cutOf = (config: ApiConfig, { id, cut }: EditStep) => once(editWork.cut(cut), async (): Promise<CutPhoto | null> => {
  const saved = await readCut(cut)
  if (saved) return saved
  if (editor.get().nobody.includes(cut)) return null
  const { cutPhoto } = await import('@/services/swapPlace')
  const found = await withFile(editFile.image(id), (url) => cutPhoto(config, url))
  if (!found) { await updateEditor((state) => ({ ...state, nobody: [...state.nobody, cut] })); return null }
  const { data, width, height } = found.mask
  await idbWrite<SavedCut>(editFile.cut(cut), { data: Uint8Array.from(data, (v) => Math.round(v * 255)), width, height, view: found.view })
  return found
})
export const findPerson = (config: ApiConfig, step: EditStep) =>
  track([editWork.cut(step.cut)], async () => { await cutOf(config, step) }, (reason) => t('抠出人物失败：{reason}', { reason }))

export const findSurfaces = (config: ApiConfig, step: EditStep) => track([editWork.surfaces(step.surfaces)], () => once(editWork.surfaces(step.surfaces), async () => {
  if (await idbRead(editFile.surfaces(step.surfaces))) return
  const { readSurfaces } = await import('@/services/editPhoto')
  await idbWrite(editFile.surfaces(step.surfaces), await withFile(editFile.image(step.id), (url) => readSurfaces(config, url)))
}), (reason) => t('光线准备失败：{reason}', { reason }))

// --- Things that were picked up --------------------------------------------------------------------------------

export const readLift = (name: string) => idbRead<Lift>(editFile.lift(name))
export async function saveLift(lift: Lift): Promise<string> { const name = crypto.randomUUID(); await idbWrite(editFile.lift(name), lift); return name }
export const changeLift = async (name: string, change: Partial<Lift>) => { const lift = await readLift(name); if (lift) await idbWrite(editFile.lift(name), { ...lift, ...change }) }

/** Takes the person or the painted thing out of this step. The step itself does not change. */
export const pickUp = (config: ApiConfig, photo: EditPhoto, step: EditStep, paint: Mask | null) => track([editWork.lift(step.id)], () => once(editWork.lift(step.id), async () => {
  const person = paint ? null : await personOf(config, step)
  if (!paint && !person) throw new Error(t('照片里没有找到人物'))
  const { liftOut } = await import('@/services/editPhoto')
  const name = await saveLift(await withFile(editFile.image(step.id), (url) => liftOut(config, url, paint ? { paint } : { person: person! })))
  const old = step.lift
  await patchPhoto(photo.id, (now) => ({ ...now, steps: now.steps.map((item) => (item.id === step.id ? { ...item, lift: name, spot: undefined } : item)) }))
  if (old && !editor.get().photos.some((item) => item.steps.some(({ lift }) => lift === old))) await idbDelete([editFile.lift(old)]).catch(() => {})
}), (reason) => t('拿起失败：{reason}', { reason }))
/** Forgets what was picked up, to choose something else. */
export async function putBack(photo: EditPhoto, step: EditStep) {
  const { lift } = step
  if (!lift) return
  await patchPhoto(photo.id, (now) => ({ ...now, steps: now.steps.map((item) => (item.id === step.id ? { ...item, lift: undefined, spot: undefined } : item)) }))
  if (!editor.get().photos.some((item) => item.steps.some((other) => other.lift === lift))) await idbDelete([editFile.lift(lift)]).catch(() => {})
}
export const measureLift = (config: ApiConfig, name: string) => track([editWork.ground(name)], () => once(editWork.ground(name), async () => {
  const lift = await readLift(name)
  if (!lift || lift.ground !== undefined) return
  const { measurePlate } = await import('@/services/editPhoto')
  await changeLift(name, await withUrl(lift.plate, (url) => measurePlate(config, url)))
}), (reason) => t('空间测量失败：{reason}', { reason }))

// --- Work ------------------------------------------------------------------------------------------------------

export interface EditJob { id: string; photoId: string; name: string }
let jobs: EditJob[] = []
const listeners = new Set<() => void>()
const setJobs = (next: EditJob[]) => { jobs = next; listeners.forEach((listener) => listener()) }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
/** Steps that are being made, the first one right now. */
export const useEditJobs = () => useSyncExternalStore(subscribe, () => jobs)

/** Its picture is not kept. What ComfyUI has already started runs to its end. */
export const cancelJob = (id: string) => setJobs(jobs.filter((job) => job.id !== id))
const wanted = (id: string) => jobs.some((job) => job.id === id)

/** One after another: ComfyUI has one graphics card, and the browser holds several large pictures for each. */
let line: Promise<unknown> = Promise.resolve()
export function runEdit(photo: EditPhoto, name: string, make: (url: string, step: EditStep) => Promise<Omit<NewStep, 'name'>>) {
  const step = stepOf(photo), job = { id: crypto.randomUUID(), photoId: photo.id, name }
  setJobs([...jobs, job])
  const mine = line.then(async () => {
    if (!wanted(job.id)) return
    const made = await withFile(editFile.image(step.id), (url) => make(url, step))
    if (wanted(job.id)) await addStep(photo.id, step, { ...made, name })
  }).catch((error) => { if (wanted(job.id)) toast.error(t('{name}失败：{reason}', { name, reason: error instanceof Error ? error.message : String(error) })) })
    .finally(() => setJobs(jobs.filter(({ id }) => id !== job.id)))
  line = mine
  return mine
}

/** The person in the photo, needed to keep them. */
export async function personOf(config: ApiConfig, step: EditStep) { return (await cutOf(config, step))?.mask ?? null }

/** Only looks for the person when ComfyUI can; otherwise what is known. */
export const outlineOf = async (config: ApiConfig, step: EditStep, ready: boolean) => (ready ? personOf(config, step) : (await readCut(step.cut))?.mask ?? null)

export const DEFAULT_LIGHT_SHARE = 80
export const changePlace = (config: ApiConfig, photo: EditPhoto, plan: SwapPlan, name: string, scene?: SceneItem) => runEdit(photo, name, async (url, step) => {
  const cut = await cutOf(config, step)
  if (!cut) throw new Error(t('照片里没有找到人物'))
  const { swapPlace, finishSwap } = await import('@/services/swapPlace')
  const { drawn, same } = await swapPlace(config, { url, cut }, plan, scene)
  const blob = await withUrl(drawn, (drawnUrl) => finishSwap(url, drawnUrl, cut.mask, DEFAULT_LIGHT_SHARE))
  return { kind: 'place', blob, drawn, rebuilt: true, place: { plan, light: DEFAULT_LIGHT_SHARE, same } }
})

/** Another share of the light of the new place on the person; needs no image model. */
export const tunePlace = (photoId: string, step: EditStep, light: number) => track([editWork.tune(step.id)], async () => {
  const cut = await readCut(step.cut)
  if (!cut || !step.from || !step.place) return
  const { finishSwap } = await import('@/services/swapPlace')
  const blob = await withFile(editFile.image(step.from), (photo) => withFile(editFile.drawn(step.id), (drawn) => finishSwap(photo, drawn, cut.mask, light)))
  await saveImage(step.id, blob)
  await patchPhoto(photoId, (photo) => ({ ...photo, steps: photo.steps.map((item) => (item.id === step.id && item.place ? { ...item, place: { ...item.place, light }, version: item.version + 1 } : item)) }))
}, (reason) => t('更换背景失败：{reason}', { reason }))

const fileName = (photo: EditPhoto, step: EditStep) => `${photo.name} ${step.id === photo.id ? '' : step.name}`.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'photo'
const ending = (blob: Blob) => (blob.type === 'image/png' ? 'png' : 'jpg')
function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
async function asPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  const image = await createImageBitmap(blob), canvas = new OffscreenCanvas(image.width, image.height)
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  image.close()
  return canvas.convertToBlob({ type: 'image/png' })
}

export async function downloadStep(photo: EditPhoto, step: EditStep, png = false) {
  const found = await idbRead<Blob>(editFile.image(step.id))
  if (!found) { toast.error(t('图片读取失败')); return }
  const blob = png ? await asPng(found) : found
  save(blob, `${fileName(photo, step)}.${ending(blob)}`)
}
/** The open step of every photo in one file. */
export async function downloadAll(photos: EditPhoto[]) {
  const { zipFiles } = await import('@/lib/zip'), used = new Set<string>(), files: { name: string; blob: Blob; date: Date }[] = []
  for (const photo of photos) {
    const step = stepOf(photo), blob = await idbRead<Blob>(editFile.image(step.id))
    if (!blob) continue
    let name = fileName(photo, step)
    for (let n = 2; used.has(name); n++) name = `${fileName(photo, step)} ${n}`
    used.add(name)
    files.push({ name: `${name}.${ending(blob)}`, blob, date: new Date() })
  }
  if (files.length) save(await zipFiles(files), 'photos.zip')
}
export async function copyStep(step: EditStep) {
  try {
    // Safari only allows this while the click is handled, so the picture may follow later.
    const png = idbRead<Blob>(editFile.image(step.id)).then((blob) => { if (!blob) throw new Error(t('图片读取失败')); return asPng(blob) })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    toast.success(t('图片已复制'))
  } catch { toast.error(t('无法复制图片。')) }
}

// --- From the first version ------------------------------------------------------------------------------------

interface OldSwaps { photos: { id: string; name: string }[]; results: { id: string; photoId: string; name: string; plan: SwapPlan; light: number; same: number }[] }
/** The page once only changed backgrounds. Its photos and pictures become photos with steps. */
export const takeOverSwaps = () => once('edit:old', async () => {
  const old = await idbRead<OldSwaps>('pose_atlas_swaps_v1').catch(() => undefined)
  if (!old) return
  await editor.ready()
  for (const { id, name } of old.photos.toReversed()) {
    const blob = await idbRead<Blob>(`swap_photo_${id}`)
    if (!blob || editor.get().photos.some((photo) => photo.id === id)) continue
    const steps: EditStep[] = [{ id, kind: 'photo', name: t('原照片'), ...(await saveImage(id, blob)), cut: id, surfaces: id, version: 0 }]
    const cut = await idbRead<SavedCut>(`swap_cut_${id}`)
    if (cut) await idbWrite(editFile.cut(id), cut)
    for (const result of old.results.filter((item) => item.photoId === id).toReversed()) {
      const drawn = await idbRead<Blob>(`swap_drawn_${result.id}`), known = await readCut(id)
      if (!drawn || !known) continue
      const { finishSwap } = await import('@/services/swapPlace')
      const picture = await withUrl(blob, (url) => withUrl(drawn, (drawnUrl) => finishSwap(url, drawnUrl, known.mask, result.light)))
      await idbWrite(editFile.drawn(result.id), drawn)
      steps.push({ id: result.id, kind: 'place', name: result.name, ...(await saveImage(result.id, picture)), from: id, cut: id, surfaces: result.id, place: { plan: result.plan, light: result.light, same: result.same }, version: 0 })
    }
    await updateEditor((state) => ({ ...state, photos: [{ id, name, steps, current: id }, ...state.photos] }))
  }
  // Only now that everything is saved in its new place.
  await idbDelete(['pose_atlas_swaps_v1', ...old.photos.flatMap(({ id }) => [`swap_photo_${id}`, `swap_cut_${id}`]), ...old.results.flatMap(({ id }) => [`swap_drawn_${id}`, `swap_shown_${id}`])])
})
