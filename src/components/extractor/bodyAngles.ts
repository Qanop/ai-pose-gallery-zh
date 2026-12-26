import { getLang, t } from '@/i18n'
import { angleCamera, orbit, photoTilt } from '@/lib/bodyCamera'
import { measuredDescription, poseWords } from '@/lib/bodyFigure'
import { describeLanguage } from '@/lib/describe'
import type { PosePhoto, Proposal } from '@/lib/photoshoot'
import { addAngleOption, type Angle, anglePoseId, type MyPose, replacePoseImage } from '@/lib/poseAngles'
import { updateMyPoses, updatePhotoshoot, updatePosePhotos } from '@/store/photoshootStore'
import { spaceService, track } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'

export const angleKey = (poseId: string, angle: Angle) => `${poseId}:${angle}`

const failed = (reason: string) => t('没有画出 3D 人体：{reason}', { reason })

/** `count` more pictures for each of these angles, all from one 3D body. */
export async function drawAngles(config: ApiConfig, wanted: { pose: MyPose; angles: Angle[] }[], count = 1) {
  for (const { pose, angles } of wanted) {
    await track(angles.flatMap((angle) => Array.from({ length: count }, () => angleKey(pose.id, angle))), async () => {
      const { readBodyFrom, figureBody, bodyCards } = await spaceService()
      const read = pose.figure ? figureBody(pose.figure) : await readBodyFrom(config, pose.photo, photoTilt(pose.own))
      const views = angles.flatMap((angle) => {
        const first = pose.angles[angle]?.options.filter((option) => option.depth).length ?? 0
        return Array.from({ length: count }, (_, i) => ({ angle, camera: angleCamera(read.body, angle, first + i) }))
      })
      const cards = await bodyCards(config, read, views.map((view) => view.camera))
      const options = views.map(({ angle }, i) => {
        // The first 3D picture takes the place of a drawing, because it fits the other angles.
        const choose = !pose.angles[angle]?.options.some((option) => option.depth) && !views.slice(0, i).some((view) => view.angle === angle)
        return { angle, choose, option: { id: crypto.randomUUID(), ...cards[i] } }
      })
      await updateMyPoses((list) => list.map((item) => (item.id === pose.id ? options.reduce((changed, { angle, option, choose }) => addAngleOption(changed, angle, option, choose), item) : item)))
      const chosen = options.filter((option) => option.choose)
      if (chosen.length) await updatePhotoshoot((state) => chosen.reduce((changed, { angle, option }) => replacePoseImage(changed, anglePoseId(pose, angle), option.url, option.depth), state))
    }, failed)
  }
}

/** The pose of the photo as a 3D body, seen exactly as in the photo. Returns the photo with what was measured, or null without a body. */
export async function drawPhotoPose(config: ApiConfig, photo: PosePhoto): Promise<PosePhoto | null> {
  let result: PosePhoto | null = null
  await track([photo.id], async () => {
    const { readPhotoBody, bodyCards } = await spaceService()
    const read = await readPhotoBody(config, photo, photoTilt(photo.angle))
    if (!read) return
    const { body } = read
    const center = body.min.map((value, i) => (value + body.max[i]) / 2) as [number, number, number]
    const size = Math.hypot(...body.max.map((value, i) => value - body.min[i]))
    const [card] = await bodyCards(config, read, [orbit(center, 0, read.seen, 4, Math.min(90, size * 18))])
    const proposal: Proposal = { id: crypto.randomUUID(), ...card, ...(read.figure && { figure: read.figure }) }
    const words = read.joints && poseWords(read.joints, read.folded, describeLanguage(getLang()), photo.look)
    const learn = (item: PosePhoto): PosePhoto => {
      if (!words) return item
      const automatic = item.auto !== undefined && item.auto === item.hint
      const hint = automatic ? measuredDescription(item.hint!, words, /[\u4e00-\u9fff]/.test(item.hint!) ? '，' : ', ') : item.hint
      return { ...item, sides: words.sides, hint, ...(automatic && { auto: hint }) }
    }
    await updatePosePhotos((list) => list.map((item) => (item.id === photo.id ? { ...learn(item), proposals: [proposal, ...item.proposals] } : item)))
    result = { ...learn(photo), proposals: [proposal, ...photo.proposals] }
  }, failed)
  return result
}
