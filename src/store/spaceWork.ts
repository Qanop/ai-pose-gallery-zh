// Work that ComfyUI does next to the image queue: 3D bodies and room measurements. It goes on when the page changes.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import type { SceneItem } from '@/lib/photoshoot'
import { editScene, updateMyScenes } from '@/store/photoshootStore'
import type { ApiConfig } from '@/types/gallery'

export const spaceService = () => import('@/services/comfyBody')

/** Whether ComfyUI can turn a picture into a 3D body, and whether it can also measure rooms. */
export function useSpaceModel(config: ApiConfig, need: 'body' | 'room'): boolean {
  const [ready, setReady] = useState(false)
  const { baseUrl, apiKey } = config.providers.comfyui
  useEffect(() => {
    let current = true
    void spaceService().then(({ canReadBodies, canMeasureRooms }) => (need === 'body' ? canReadBodies : canMeasureRooms)(config)).then((yes) => { if (current) setReady(yes) })
    return () => { current = false }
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

/** Finds the floor and the free space of a scene, so people get their real size in it. */
export async function measureSavedScene(config: ApiConfig, scene: SceneItem) {
  if (working[scene.id]) return
  await track([scene.id], async () => {
    const { measureScene } = await spaceService()
    await editScene(scene.id, { space: await measureScene(config, scene.url) })
  }, (reason) => (reason === 'No floor found' ? t('「{name}」里没有找到地面，人物大小仍由模型决定。', { name: scene.name }) : t('空间测量失败：{reason}', { reason })))
}

/** Into the library, and measured right away where that is possible. */
export async function saveScenes(config: ApiConfig, scenes: SceneItem[]) {
  await updateMyScenes((list) => [...scenes, ...list])
  toast.success(t('已保存到背景库'))
  const { canMeasureRooms } = await spaceService()
  if (await canMeasureRooms(config)) for (const scene of scenes) await measureSavedScene(config, scene)
}
