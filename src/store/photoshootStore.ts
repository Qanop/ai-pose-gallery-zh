import { useEffect, useState } from 'react'
import { idbDelete, idbRead, idbWrite } from '@/lib/idbStorage'
import { toast } from '@/lib/notifications'
import {
  activeSet, addPoses, createSet, EMPTY_PHOTOSHOOT, type JobTarget, patchPose, patchSet, type PhotoshootState, type PosePhoto,
  removePose, removeSet, repairedShot, removeShots, type SceneItem, type SetLight, type Shot, shotFileNames, shotImageKey, type SourcePhoto,
} from '@/lib/photoshoot'
import type { ScenePhoto } from '@/lib/sceneExtract'
import { addAngleOption, type Angle, anglePoseId, type MyPose, replacePoseImage } from '@/lib/poseAngles'
import { zipFiles } from '@/lib/zip'
import type { OutfitPhoto } from '@/lib/outfitExtract'
import { loadImage } from '@/services/aiShared'
import type { CostumeItem, ImageProviderId, PoseItem } from '@/types/gallery'
import { t } from '@/i18n'
import { createPersistedStore } from './persistedStore'

const photoshoot = createPersistedStore<PhotoshootState>('pose_atlas_photoshoot_v1', EMPTY_PHOTOSHOOT)
const photos = createPersistedStore<PosePhoto[]>('pose_atlas_pose_photos_v1', [])

const outfitPhotos = createPersistedStore<OutfitPhoto[]>('pose_atlas_outfit_photos_v1', [])
const myOutfits = createPersistedStore<CostumeItem[]>('pose_atlas_my_outfits_v1', [])
const scenePhotos = createPersistedStore<ScenePhoto[]>('pose_atlas_scene_photos_v1', [])
const myScenes = createPersistedStore<SceneItem[]>('pose_atlas_my_scenes_v1', [])
const myPoses = createPersistedStore<MyPose[]>('pose_atlas_my_poses_v1', [])
/** Edited extraction prompts, keyed by kind and prompt family. Missing means the automatic one. */
const extractPrompts = createPersistedStore<Record<string, string | undefined>>('pose_atlas_extract_prompts_v1', {})

export const usePhotoshoot = photoshoot.use
export const usePosePhotos = photos.use
export const useOutfitPhotos = outfitPhotos.use
export const useMyOutfits = myOutfits.use
export const useScenePhotos = scenePhotos.use
export const useMyScenes = myScenes.use
export const useMyPoses = myPoses.use
export const useExtractPrompts = extractPrompts.use

const reportFailure = () => { toast.error(t('写真会话保存失败，请检查浏览器存储空间')) }

export function updatePhotoshoot(change: (state: PhotoshootState) => PhotoshootState) {
  return photoshoot.update(change).catch(reportFailure)
}

export function updatePosePhotos(change: (state: PosePhoto[]) => PosePhoto[]) {
  return photos.update(change).catch(reportFailure)
}

export const updateOutfitPhotos = (change: (state: OutfitPhoto[]) => OutfitPhoto[]) => outfitPhotos.update(change).catch(reportFailure)
export const updateMyOutfits = (change: (state: CostumeItem[]) => CostumeItem[]) => myOutfits.update(change).catch(reportFailure)
export const updateScenePhotos = (change: (state: ScenePhoto[]) => ScenePhoto[]) => scenePhotos.update(change).catch(reportFailure)
export const updateMyScenes = (change: (state: SceneItem[]) => SceneItem[]) => myScenes.update(change).catch(reportFailure)
export const updateMyPoses = (change: (state: MyPose[]) => MyPose[]) => myPoses.update(change).catch(reportFailure)

/** Use another image for an angle, here and in every group that has it. */
export async function chooseAngle(pose: MyPose, angle: Angle, optionId: string) {
  const option = pose.angles[angle]?.options.find((item) => item.id === optionId)
  if (!option) return
  await updateMyPoses((list) => list.map((item) => (item.id === pose.id && item.angles[angle] ? { ...item, angles: { ...item.angles, [angle]: { ...item.angles[angle], chosen: optionId } } } : item)))
  await updatePhotoshoot((state) => replacePoseImage(state, anglePoseId(pose, angle), option.url, option.depth))
}

/** Groups keep a copy of their scene, so a change goes there too. */
type SceneChange = Partial<Pick<SceneItem, 'name' | 'words' | 'space'>>
export async function editScene(id: string, change: SceneChange | ((scene: SceneItem) => SceneChange)) {
  const changed = (scene: SceneItem) => ({ ...scene, ...(typeof change === 'function' ? change(scene) : change) })
  await updateMyScenes((list) => list.map((scene) => (scene.id === id ? changed(scene) : scene)))
  if (photoshoot.get().sets.some((set) => set.sceneImage?.id === id)) {
    await updatePhotoshoot((state) => ({ ...state, sets: state.sets.map((set) => (set.sceneImage?.id === id ? { ...set, sceneImage: changed(set.sceneImage) } : set)) }))
  }
}
export const setExtractPrompt = (key: string, text: string | null) => extractPrompts.update((state) => ({ ...state, [key]: text ?? undefined })).catch(reportFailure)

export function newSet(name?: string) {
  return updatePhotoshoot((state) => createSet(state, crypto.randomUUID(), name || t('选组 {n}', { n: state.sets.length + 1 })))
}

/** Every shot of the active group gets this light; without a group, one is created. Undefined takes the light away. */
export function setGroupLight(light?: SetLight) {
  return updatePhotoshoot((state) => {
    if (!light && !activeSet(state)) return state
    const base = activeSet(state) ? state : createSet(state, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
    return patchSet(base, activeSet(base)!.id, { light })
  })
}

/** Groups keep a copy of their light, so a corrected or renamed setup goes there too. */
export async function editGroupLight(light: SetLight) {
  if (!photoshoot.get().sets.some((set) => set.light?.id === light.id)) return
  await updatePhotoshoot((state) => ({ ...state, sets: state.sets.map((set) => (set.light?.id === light.id ? { ...set, light } : set)) }))
}

/** Add to, or remove from, the active group; the first pose creates one. */
export function togglePoseInSet(pose: PoseItem) {
  return updatePhotoshoot((state) => {
    const base = activeSet(state) ? state : createSet(state, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
    const set = activeSet(base)!
    return set.poses.some((item) => item.id === pose.id) ? removePose(base, set.id, pose.id) : addPoses(base, set.id, [pose])
  })
}

export async function deleteSet(id: string) {
  const keys = photoshoot.get().shots.filter((shot) => shot.setId === id).map((shot) => shotImageKey(shot.id))
  await updatePhotoshoot((state) => removeSet(state, id))
  await idbDelete(keys).catch(reportFailure)
}

/** False when the list could not be saved; the images are kept then. */
export async function deleteShots(ids: string[]): Promise<boolean> {
  try {
    await photoshoot.update((state) => removeShots(state, ids))
  } catch {
    reportFailure()
    return false
  }
  await idbDelete(ids.map(shotImageKey)).catch(reportFailure)
  return true
}

/** Reference images stay small: the library uses 900 x 1200. */
async function referencePng(src: string, maxSide = 1200): Promise<string> {
  const img = await loadImage(src)
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

/** Store a finished image where its job asked for it. Throws when it could not be saved. */
export async function deliverJobResult(target: JobTarget, result: { imageUrl: string; model: string; provider: ImageProviderId; prompt: string }) {
  if (target.kind === 'proposal' || target.kind === 'outfit' || target.kind === 'scene') {
    const proposal = { id: crypto.randomUUID(), url: await referencePng(result.imageUrl) }
    const add = <T extends SourcePhoto>(list: T[]) => list.map((photo) => (photo.id === target.photoId ? { ...photo, proposals: [...photo.proposals, proposal] } : photo))
    await (target.kind === 'proposal' ? photos.update(add) : target.kind === 'outfit' ? outfitPhotos.update(add) : scenePhotos.update(add))
    return
  }
  if (target.kind === 'angle') {
    const option = { id: crypto.randomUUID(), url: await referencePng(result.imageUrl) }
    await myPoses.update((list) => list.map((pose) => (pose.id === target.poseId ? addAngleOption(pose, target.angle, option) : pose)))
    return
  }
  if (target.kind === 'depth') {
    const url = await referencePng(result.imageUrl)
    await photoshoot.update((state) => patchPose(state, target.setId, target.poseId, { 深度图: url }))
    return
  }
  await photoshoot.ready()
  const pose = photoshoot.get().sets.find((set) => set.id === target.setId)?.poses.find((item) => item.id === target.poseId)
  const shot: Shot = {
    id: crypto.randomUUID(), setId: target.setId, poseId: target.poseId, poseName: pose?.姿势名称 ?? '', createdAt: Date.now(),
    provider: result.provider, model: result.model, prompt: target.prompt ?? result.prompt, family: target.family, look: target.look, place: target.place, fixOf: target.fixOf, isNew: true,
  }
  await addShot(shot, await (await fetch(result.imageUrl)).blob())
}

/** Image first: a shot in the list must always have its image. */
async function addShot(shot: Shot, image: Blob) {
  await idbWrite(shotImageKey(shot.id), image)
  await photoshoot.update((state) => ({ ...state, shots: [shot, ...state.shots] }))
}

/** '' when the old shot was deleted in the meantime. */
export async function saveRepairedShot({ id }: Shot, image: Blob): Promise<string> {
  const now = photoshoot.get().shots.find((shot) => shot.id === id)
  if (!now) return ''
  const shot = repairedShot(now, crypto.randomUUID(), Date.now())
  await addShot(shot, image)
  return shot.id
}

/** An object URL; whoever asks for it also gives it back. */
export async function readShotImage(id: string): Promise<string> {
  const blob = await idbRead<Blob>(shotImageKey(id))
  if (!blob) throw new Error(t('图片读取失败'))
  return URL.createObjectURL(blob)
}

const extensionOf = (blob: Blob) => blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'

/** Saves shots as one ZIP file, in the given order. */
export async function downloadShots(shots: { shot: Shot; name: string }[], title: string) {
  const found = (await Promise.all(shots.map(async (item) => ({ ...item, blob: await idbRead<Blob>(shotImageKey(item.shot.id)) })))).flatMap((item) => (item.blob ? [{ ...item, blob: item.blob }] : []))
  if (!found.length) throw new Error('No images')
  const names = shotFileNames(found.map((item) => item.name), found.map((item) => extensionOf(item.blob)))
  const zip = await zipFiles(found.map(({ blob, shot }, i) => ({ name: names[i], blob, date: new Date(shot.createdAt) })))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(zip)
  link.download = shotFileNames([title], ['zip'])[0].replace(/^1 /, '')
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** Object URL of a stored shot; loaded on demand so a long session does not keep every image in memory twice. */
export function useShotImage(id: string): { url: string; extension: string } {
  const [image, setImage] = useState({ url: '', extension: 'png' })
  useEffect(() => {
    let current = ''
    let active = true
    idbRead<Blob>(shotImageKey(id)).then((blob) => {
      if (!active || !blob) return
      current = URL.createObjectURL(blob)
      setImage({ url: current, extension: extensionOf(blob) })
    }).catch(() => {})
    return () => {
      active = false
      if (current) URL.revokeObjectURL(current)
    }
  }, [id])
  return image
}
