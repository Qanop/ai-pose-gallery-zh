// The second pass over finished shots. It runs next to the image queue, one photo after another.
import { useSyncExternalStore } from 'react'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import type { Shot } from '@/lib/photoshoot'
import { readShotImage, saveRepairedShot } from '@/store/photoshootStore'
import type { ApiConfig } from '@/types/gallery'

export interface Repairs {
  /** Shots that still wait, the first one is being made right now. */
  ids: string[]
  /** Finished ones since the line was last empty. */
  done: number
}
const NONE: Repairs = { ids: [], done: 0 }
let repairs = NONE
const listeners = new Set<() => void>()
const ask = (event: BeforeUnloadEvent) => event.preventDefault()
const set = (next: Repairs) => {
  repairs = next.ids.length ? next : NONE
  // A refresh would lose the waiting ones.
  if (repairs.ids.length) window.addEventListener('beforeunload', ask)
  else window.removeEventListener('beforeunload', ask)
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useRepairs = () => useSyncExternalStore(subscribe, () => repairs)

/** What ComfyUI has already started runs to its end, but is not kept. */
export const stopRepairs = () => set(NONE)

let line: Promise<unknown> = Promise.resolve()
/** Every repaired photo becomes a shot of its own next to the old one. Gives the id of the new shot, '' without one. */
export function repairShot(config: ApiConfig, shot: Shot): Promise<string> {
  if (repairs.ids.includes(shot.id)) return Promise.resolve('')
  set({ ...repairs, ids: [...repairs.ids, shot.id] })
  const mine = line.then(async () => {
    if (!repairs.ids.includes(shot.id)) return ''
    try {
      const [{ addDetail }, url] = await Promise.all([import('@/services/editPhoto'), readShotImage(shot.id)])
      let blob: Blob
      try { blob = await addDetail(config, url) } finally { URL.revokeObjectURL(url) }
      if (!repairs.ids.includes(shot.id)) return ''
      const id = await saveRepairedShot(shot, blob)
      set({ ids: repairs.ids.filter((item) => item !== shot.id), done: repairs.done + 1 })
      return id
    } catch (error) {
      if (!repairs.ids.includes(shot.id)) return ''
      // The next ones would fail for the same reason.
      stopRepairs()
      toast.error(t('{name}失败：{reason}', { name: t('修复细节'), reason: error instanceof Error ? error.message : String(error) }))
      return ''
    }
  })
  line = mine
  return mine
}
