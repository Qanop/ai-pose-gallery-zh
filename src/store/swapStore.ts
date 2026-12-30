// Photos that get another place, and the pictures made from them. Runs on when the page changes.
import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import { idbDelete, idbRead, idbWrite } from '@/lib/idbStorage'
import { toast } from '@/lib/notifications'
import type { SceneItem } from '@/lib/photoshoot'
import type { PhotoView } from '@/lib/swapCamera'
import { type Adjust, NO_ADJUST, type SwapPlan } from '@/lib/swapPlan'
import type { CutPhoto } from '@/services/swapPlace'
import type { ApiConfig } from '@/types/gallery'
import { createPersistedStore } from './persistedStore'
import { track } from './spaceWork'

export interface SwapPhoto {
  id: string
  name: string
  width: number
  height: number
  /** Whether the person was found. Missing until somebody looked. */
  person?: boolean
  /** Removed from the list, but its results still need it. */
  hidden?: true
}

export interface SwapResult {
  id: string
  photoId: string
  /** Of the place. */
  name: string
  plan: SwapPlan
  /** 0 to 100. */
  light: number
  same: number
  /** Counts up when the picture was put together again. */
  version: number
}

export interface SwapState {
  photos: SwapPhoto[]
  results: SwapResult[]
  active?: string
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

const swaps = createPersistedStore<SwapState>('pose_atlas_swaps_v1', { photos: [], results: [], from: 'scene', adjust: NO_ADJUST, words: '', changes: [], extra: '' })
export const useSwaps = swaps.use
export const updateSwaps = (change: (state: SwapState) => SwapState) => swaps.update(change).catch(() => { toast.error(t('写真会话保存失败，请检查浏览器存储空间')) })
export const patchSwaps = (change: Partial<SwapState>) => updateSwaps((state) => ({ ...state, ...change }))

const service = () => import('@/services/swapPlace')

export const DEFAULT_LIGHT_SHARE = 80
/** Large enough for the screen; a download is put together in full size. */
const SHOWN_SIDE = 1400

export const swapFile = { photo: (id: string) => `swap_photo_${id}`, cut: (id: string) => `swap_cut_${id}`, drawn: (id: string) => `swap_drawn_${id}`, shown: (id: string) => `swap_shown_${id}` }
export const swapWork = { cut: (id: string) => `swap:cut:${id}`, pose: (id: string) => `swap:pose:${id}`, make: 'swap:make', finish: (id: string) => `swap:finish:${id}` }

/** A saved picture. `version` reads it again after it changed; until then the old one stays. */
export function useSwapImage(key: string | undefined, version = 0): string {
  const [image, setImage] = useState<{ key: string; url: string }>()
  useEffect(() => {
    let made = '', current = true
    if (key) void idbRead<Blob>(key).then((blob) => { if (current && blob) { made = URL.createObjectURL(blob); setImage({ key, url: made }) } }).catch(() => {})
    // The next picture is on the screen before this address becomes invalid.
    return () => { current = false; if (made) setTimeout(() => URL.revokeObjectURL(made), 2000) }
  }, [key, version])
  return image && image.key === key ? image.url : ''
}

async function withFile<T>(key: string, work: (url: string) => Promise<T>): Promise<T> {
  const blob = await idbRead<Blob>(key)
  if (!blob) throw new Error(t('图片读取失败'))
  const url = URL.createObjectURL(blob)
  try { return await work(url) } finally { URL.revokeObjectURL(url) }
}

// --- Photos ----------------------------------------------------------------------------------------------------

interface SavedCut { data: Uint8Array; width: number; height: number; view: PhotoView | null }
const patchPhoto = (id: string, change: Partial<SwapPhoto>) => updateSwaps((state) => ({ ...state, photos: state.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)) }))

export async function readCut(id: string): Promise<CutPhoto | null> {
  const saved = await idbRead<SavedCut>(swapFile.cut(id))
  return saved ? { mask: { data: Float32Array.from(saved.data, (v) => v / 255), width: saved.width, height: saved.height }, view: saved.view } : null
}

const cutting = new Map<string, Promise<CutPhoto>>()
function cutOf(config: ApiConfig, id: string): Promise<CutPhoto> {
  const running = cutting.get(id)
  if (running) return running
  const made = (async () => {
    const saved = await readCut(id)
    if (saved) return saved
    const { cutPhoto } = await service()
    const cut = await withFile(swapFile.photo(id), (url) => cutPhoto(config, url))
    if (!cut) { await patchPhoto(id, { person: false }); throw new Error(t('照片里没有找到人物')) }
    const { data, width, height } = cut.mask
    await idbWrite<SavedCut>(swapFile.cut(id), { data: Uint8Array.from(data, (v) => Math.round(v * 255)), width, height, view: cut.view })
    await patchPhoto(id, { person: true })
    return cut
  })().finally(() => cutting.delete(id))
  cutting.set(id, made)
  return made
}

/** Finds the person and the camera, so the preview and the first picture come sooner. */
export const cutSwapPhoto = (config: ApiConfig, id: string) =>
  track([swapWork.cut(id)], async () => { await cutOf(config, id) }, (reason) => t('抠出人物失败：{reason}', { reason }))

export async function addSwapPhoto(config: ApiConfig, name: string, blob: Blob) {
  const { width, height } = await createImageBitmap(blob)
  const id = crypto.randomUUID()
  await idbWrite(swapFile.photo(id), blob)
  await updateSwaps((state) => ({ ...state, photos: [{ id, name, width, height }, ...state.photos], active: id, adjust: NO_ADJUST }))
  const { canSwapPlaces } = await service()
  if (await canSwapPlaces(config)) void cutSwapPhoto(config, id)
}

/** Its results stay, and with them the photo that they are put together from. */
export async function removeSwapPhoto(id: string) {
  const used = swaps.get().results.some((result) => result.photoId === id)
  await updateSwaps((state) => {
    const photos = used ? state.photos.map((photo) => (photo.id === id ? { ...photo, hidden: true as const } : photo)) : state.photos.filter((photo) => photo.id !== id)
    return { ...state, photos, ...(state.active === id && { active: photos.find((photo) => !photo.hidden)?.id, adjust: NO_ADJUST }) }
  })
  if (!used) await idbDelete([swapFile.photo(id), swapFile.cut(id)]).catch(() => {})
}

export async function correctSwapPose(config: ApiConfig, photo: SwapPhoto, words: string) {
  await track([swapWork.pose(photo.id)], async () => {
    const { correctPose } = await service()
    const blob = await withFile(swapFile.photo(photo.id), (url) => correctPose(config, url, words))
    await addSwapPhoto(config, t('{name} · 新姿势', { name: photo.name }), blob)
    toast.success(t('新姿势的照片已加入，并已选中。'))
  }, (reason) => t('姿势修正失败：{reason}', { reason }))
}

// --- Results ---------------------------------------------------------------------------------------------------

/** One after another: the browser holds several large pictures for each. */
let line: Promise<unknown> = Promise.resolve()

export function makeSwap(config: ApiConfig, photoId: string, plan: SwapPlan, name: string, scene?: SceneItem) {
  void track([swapWork.make], () => {
    const mine = line.then(async () => {
      const cut = await cutOf(config, photoId)
      const { swapPlace, finishSwap } = await service()
      const id = crypto.randomUUID()
      await withFile(swapFile.photo(photoId), async (url) => {
        const { drawn, same } = await swapPlace(config, { url, cut }, plan, scene)
        await idbWrite(swapFile.drawn(id), drawn)
        const drawnUrl = URL.createObjectURL(drawn)
        try { await idbWrite(swapFile.shown(id), await finishSwap(url, drawnUrl, cut.mask, DEFAULT_LIGHT_SHARE, SHOWN_SIDE)) } finally { URL.revokeObjectURL(drawnUrl) }
        await updateSwaps((state) => ({ ...state, results: [{ id, photoId, name, plan, light: DEFAULT_LIGHT_SHARE, same, version: 0 }, ...state.results] }))
      })
    })
    line = mine.catch(() => {})
    return mine
  }, (reason) => t('更换背景失败：{reason}', { reason }))
}

async function finished({ id, photoId }: SwapResult, light: number, maxSide?: number): Promise<Blob> {
  const cut = await readCut(photoId)
  if (!cut) throw new Error(t('图片读取失败'))
  const { finishSwap } = await service()
  return withFile(swapFile.photo(photoId), (photo) => withFile(swapFile.drawn(id), (drawn) => finishSwap(photo, drawn, cut.mask, light, maxSide)))
}

export const lightSwap = (result: SwapResult, light: number) => track([swapWork.finish(result.id)], async () => {
  await idbWrite(swapFile.shown(result.id), await finished(result, light, SHOWN_SIDE))
  await updateSwaps((state) => ({ ...state, results: state.results.map((item) => (item.id === result.id ? { ...item, light, version: item.version + 1 } : item)) }))
}, (reason) => t('更换背景失败：{reason}', { reason }))

/** In the size of the photo. */
export const downloadSwap = (result: SwapResult, photoName: string) => track([swapWork.finish(result.id)], async () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await finished(result, result.light))
  link.download = `${`${photoName} ${result.name}`.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'photo'}.jpg`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}, (reason) => t('下载失败：{reason}', { reason }))

export async function removeSwap({ id, photoId }: SwapResult) {
  await updateSwaps((state) => {
    const results = state.results.filter((result) => result.id !== id)
    const unused = !results.some((result) => result.photoId === photoId)
    return { ...state, results, photos: state.photos.filter((photo) => photo.id !== photoId || !photo.hidden || !unused) }
  })
  const files = [swapFile.drawn(id), swapFile.shown(id)]
  if (!swaps.get().photos.some((photo) => photo.id === photoId)) files.push(swapFile.photo(photoId), swapFile.cut(photoId))
  await idbDelete(files).catch(() => {})
}

