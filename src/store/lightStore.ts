import { t } from '@/i18n'
import type { LightReading, LightSetup } from '@/lib/lightSetup'
import { toast } from '@/lib/notifications'
import { groupLight } from '@/lib/photoshoot'
import type { ApiConfig } from '@/types/gallery'
import { createPersistedStore } from './persistedStore'
import { editGroupLight } from './photoshootStore'
import { spaceService, track } from './spaceWork'

const setups = createPersistedStore<LightSetup[]>('pose_atlas_light_v1', [])

export const useLightSetups = setups.use
export const updateLightSetups = (change: (list: LightSetup[]) => LightSetup[]) =>
  setups.update(change).catch(() => { toast.error(t('写真会话保存失败，请检查浏览器存储空间')) })
export async function patchLightSetup(id: string, change: (setup: LightSetup) => LightSetup) {
  await updateLightSetups((list) => list.map((item) => (item.id === id ? change(item) : item)))
  const setup = setups.get().find((item) => item.id === id)
  const light = setup && groupLight(setup)
  if (light) await editGroupLight(light)
}

export const lightKey = (id: string, whose: 'goal' | 'mine') => `light:${whose}:${id}`

/** Reads the light of a photo where ComfyUI has the model for it. */
export async function readLightOf(config: ApiConfig, id: string, whose: 'goal' | 'mine', url: string) {
  await track([lightKey(id, whose)], async () => {
    const { canDescribe, readLight } = await spaceService()
    if (!(await canDescribe(config))) return
    const reading: LightReading = await readLight(config, url)
    // The photo may have been exchanged in the meantime.
    await patchLightSetup(id, (setup) => (whose === 'goal' ? { ...setup, reading } : setup.mine?.url === url ? { ...setup, mine: { ...setup.mine, reading } } : setup))
  }, (reason) => t('光线解析失败：{reason}', { reason }))
}
