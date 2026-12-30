// Work that ComfyUI does next to the image queue: 3D bodies, room measurements and descriptions. It goes on when the page changes.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { getLang, t } from '@/i18n'
import { type DescribeKind, describeLanguage } from '@/lib/describe'
import { toast } from '@/lib/notifications'
import type { SceneItem } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { onComfyAwake } from '@/services/comfyWake'
import { editScene, updateMyScenes } from '@/store/photoshootStore'
import type { ApiConfig } from '@/types/gallery'

export const spaceService = () => import('@/services/comfyBody')

type Need = 'body' | 'room' | 'words' | 'swap' | 'surfaces'
const CHECK: Record<Need, (config: ApiConfig) => Promise<boolean>> = {
  body: async (config) => (await spaceService()).canReadBodies(config),
  room: async (config) => (await spaceService()).canMeasureRooms(config),
  words: async (config) => (await spaceService()).canDescribe(config),
  surfaces: async (config) => (await import('@/services/editPhoto')).canReadSurfaces(config),
  swap: async (config) => (await import('@/services/swapPlace')).canSwapPlaces(config),
}
/** Whether ComfyUI can turn a picture into a 3D body, also measure rooms, put a picture into words, or exchange a background. */
export function useSpaceModel(config: ApiConfig, need: Need): boolean {
  const [ready, setReady] = useState(false)
  const { baseUrl, apiKey } = config.providers.comfyui
  useEffect(() => {
    let current = true
    const check = () => void CHECK[need](config).then((yes) => { if (current) setReady(yes) })
    check()
    const stop = onComfyAwake(check)
    return () => { current = false; stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the service matters, not every other setting
  }, [config.activeProvider, baseUrl, apiKey, need])
  return ready
}

let working: Record<string, number> = {}
const listeners = new Set<() => void>()
const mark = (keys: string[], change: number) => {
  working = { ...working }
  for (const key of keys) working[key] = (working[key] ?? 0) + change
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
/** How many results are on their way, by pose angle, photo or scene. */
export const useSpaceWork = () => useSyncExternalStore(subscribe, () => working)

export async function track(keys: string[], work: () => Promise<void>, failed: (reason: string) => string) {
  mark(keys, 1)
  try { await work() } catch (error) {
    toast.error(failed(error instanceof Error ? error.message : String(error)))
  } finally { mark(keys, -1) }
}

const wordsKey = (id: string) => `words:${id}`
/** Whether this picture is being described right now. */
export const isDescribing = (work: Record<string, number>, id: string) => Boolean(work[wordsKey(id)])

/** Puts a picture into words where ComfyUI has the model for it; '' when it has not, or when it failed. */
export async function describe(config: ApiConfig, kind: DescribeKind, { id, url }: { id: string; url: string }, save: (words: string) => Promise<unknown>): Promise<string> {
  const key = wordsKey(id)
  if (working[key]) return ''
  let words = ''
  // Marked before the check, so the card is busy from the start.
  await track([key], async () => {
    const { canDescribe, describePicture } = await spaceService()
    if (!(await canDescribe(config))) return
    words = await describePicture(config, url, kind, describeLanguage(getLang()))
    await save(words)
  }, (reason) => t('自动描述失败：{reason}', { reason }))
  return words
}

/** Also names a scene whose file name said nothing. A text typed in the meantime stays. */
export const describeSavedScene = (config: ApiConfig, scene: SceneItem) =>
  describe(config, 'scene', scene, (words) => editScene(scene.id, (now) => ({
    ...((now.words ?? '') === (scene.words ?? '') && { words }),
    ...(now.name === t('背景') && { name: poseTitle(words, now.name) }),
  })))

/** Finds the floor and the free space of a scene, so people get their real size in it. */
export async function measureSavedScene(config: ApiConfig, scene: SceneItem) {
  if (working[scene.id]) return
  await track([scene.id], async () => {
    const { measureScene } = await spaceService()
    await editScene(scene.id, { space: await measureScene(config, scene.url) })
  }, (reason) => (reason === 'No floor found' ? t('「{name}」里没有找到地面，人物大小仍由模型决定。', { name: scene.name }) : t('空间测量失败：{reason}', { reason })))
}

/** Into the library, described and measured right away where that is possible. */
export async function saveScenes(config: ApiConfig, scenes: SceneItem[]) {
  await updateMyScenes((list) => [...scenes, ...list])
  toast.success(t('已保存到背景库'))
  for (const scene of scenes) if (!scene.words) void describeSavedScene(config, scene)
  const { canMeasureRooms } = await spaceService()
  if (await canMeasureRooms(config)) for (const scene of scenes) await measureSavedScene(config, scene)
}
