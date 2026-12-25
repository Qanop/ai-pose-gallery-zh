import { useEffect, useState, useSyncExternalStore } from 'react'
import { t } from '@/i18n'
import { angleCamera, orbit, photoTilt } from '@/lib/bodyCamera'
import { toast } from '@/lib/notifications'
import type { PosePhoto, Proposal } from '@/lib/photoshoot'
import { addAngleOption, type Angle, anglePoseId, type MyPose, replacePoseImage } from '@/lib/poseAngles'
import { updateMyPoses, updatePhotoshoot, updatePosePhotos } from '@/store/photoshootStore'
import type { ApiConfig } from '@/types/gallery'

const service = () => import('@/services/comfyBody')

/** True when ComfyUI can turn a photo into a 3D body. */
export function useBodyModel(config: ApiConfig): boolean {
  const [ready, setReady] = useState(false)
  const { baseUrl, apiKey } = config.providers.comfyui
  useEffect(() => {
    let current = true
    void service().then(({ canReadBodies }) => canReadBodies(config)).then((yes) => { if (current) setReady(yes) })
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the service matters, not every other setting
  }, [config.activeProvider, baseUrl, apiKey])
  return ready
}

// --- What is being drawn right now. It runs next to the image queue and keeps going when the page changes. -------

let working: Record<string, number> = {}
const listeners = new Set<() => void>()
const mark = (keys: string[], change: number) => {
  working = { ...working }
  for (const key of keys) working[key] = (working[key] ?? 0) + change
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useBodyWork = () => useSyncExternalStore(subscribe, () => working)
export const angleKey = (poseId: string, angle: Angle) => `${poseId}:${angle}`

async function track(keys: string[], work: () => Promise<void>) {
  mark(keys, 1)
  try { await work() } catch (error) {
    toast.error(t('没有画出 3D 人体：{reason}', { reason: error instanceof Error ? error.message : String(error) }))
  } finally { mark(keys, -1) }
}

/** `count` more pictures for each of these angles, all from one 3D body. */
export async function drawAngles(config: ApiConfig, wanted: { pose: MyPose; angles: Angle[] }[], count = 1) {
  for (const { pose, angles } of wanted) {
    await track(angles.flatMap((angle) => Array.from({ length: count }, () => angleKey(pose.id, angle))), async () => {
      const { readBodyFrom, bodyCards } = await service()
      const tilt = photoTilt(pose.own)
      const { image, body } = await readBodyFrom(config, pose.photo, tilt)
      const views = angles.flatMap((angle) => {
        const first = pose.angles[angle]?.options.filter((option) => option.depth).length ?? 0
        return Array.from({ length: count }, (_, i) => ({ angle, camera: angleCamera(body, angle, first + i) }))
      })
      const cards = await bodyCards(config, image, tilt, views.map((view) => view.camera))
      const options = views.map(({ angle }, i) => {
        // The first 3D picture takes the place of a drawing, because it fits the other angles.
        const choose = !pose.angles[angle]?.options.some((option) => option.depth) && !views.slice(0, i).some((view) => view.angle === angle)
        return { angle, choose, option: { id: crypto.randomUUID(), ...cards[i] } }
      })
      await updateMyPoses((list) => list.map((item) => (item.id === pose.id ? options.reduce((changed, { angle, option, choose }) => addAngleOption(changed, angle, option, choose), item) : item)))
      const chosen = options.filter((option) => option.choose)
      if (chosen.length) await updatePhotoshoot((state) => chosen.reduce((changed, { angle, option }) => replacePoseImage(changed, anglePoseId(pose, angle), option.url, option.depth), state))
    })
  }
}

/** The pose of the photo as a 3D body, seen exactly as in the photo. */
export async function drawPhotoPose(config: ApiConfig, photo: PosePhoto) {
  await track([photo.id], async () => {
    const { readBodyFrom, bodyCards } = await service()
    const tilt = photoTilt(photo.angle)
    const { image, body } = await readBodyFrom(config, photo.url, tilt)
    const center = body.min.map((value, i) => (value + body.max[i]) / 2) as [number, number, number]
    const size = Math.hypot(...body.max.map((value, i) => value - body.min[i]))
    const [card] = await bodyCards(config, image, tilt, [orbit(center, 0, tilt, 4, Math.min(90, size * 18))])
    const proposal: Proposal = { id: crypto.randomUUID(), ...card }
    await updatePosePhotos((list) => list.map((item) => (item.id === photo.id ? { ...item, proposals: [proposal, ...item.proposals] } : item)))
  })
}
