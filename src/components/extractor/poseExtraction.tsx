import type { OpenZoom } from '@/components/common/useImageZoom'
import { useQueue } from '@/components/photoshoot/useQueue'
import type { StartJobs } from '@/components/photoshoot/useStartJobs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ANGLES } from '@/api/gallery'
import { t, term } from '@/i18n'
import { activeSet, addPoses, createSet, customPose, depthJob, FIRST_PROPOSALS, photoPoseText, type PosePhoto, type Proposal, proposalJobs } from '@/lib/photoshoot'
import { type Look, LOOKS } from '@/lib/bodyFigure'
import { withDescription } from '@/lib/describe'
import { type Angle, missingAngles, newMyPose } from '@/lib/poseAngles'
import { poseTitle } from '@/lib/poseDescription'
import { updateMyPoses, updatePhotoshoot, updatePosePhotos, useMyPoses, usePhotoshoot, usePosePhotos } from '@/store/photoshootStore'
import { describe, isDescribing, spaceService, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig } from '@/types/gallery'
import { DescribeButton } from './DescribeButton'
import { PoseDescription } from './PoseDescription'
import type { Extraction } from './extraction'
import { drawAngles, drawPhotoPose } from './bodyAngles'
import { queueAngles } from './queueAngles'

/** On these, legs outside the photo can be anywhere. */
const LOW_POSE = /kneel|squat|crouch|\blying|跪|蹲|躺|趴|卧/i

function lookText(look: Look): string {
  switch (look) {
    case 'camera': return t('视线：看镜头')
    case 'left': return t('视线：看向画面左侧')
    case 'right': return t('视线：看向画面右侧')
    case 'up': return t('视线：向上看')
    case 'down': return t('视线：向下看')
  }
}

export interface ExtractPanelProps {
  canGenerate: boolean
  /** Own prompt for the model that will really run; it can differ from the one chosen in the studio. */
  templateFor: (config: ApiConfig) => string | undefined
  angleTemplateFor: (config: ApiConfig) => string | undefined
  start: StartJobs
  /** Same queue; keeps the angle prompt in its history instead. */
  startAngles: StartJobs
  onZoom: OpenZoom
}

export function usePoseExtraction({ templateFor, angleTemplateFor, start, startAngles }: ExtractPanelProps): Extraction {
  const { state: photos, loaded } = usePosePhotos()
  const { state } = usePhotoshoot()
  const { state: myPoses } = useMyPoses()
  const { statesOf } = useQueue()
  const { apiConfig } = useStudio()
  const inSpace = useSpaceModel(apiConfig, 'body')
  const canDescribe = useSpaceModel(apiConfig, 'words')
  const work = useSpaceWork()
  const set = activeSet(state)
  const untouched = photos.filter((photo) => !photo.proposals.length)
  const patch = (id: string, change: (photo: PosePhoto) => PosePhoto) => updatePosePhotos((list) => list.map((item) => (item.id === id ? change(item) : item)))

  const describePhoto = (photo: PosePhoto) => describe(apiConfig, 'pose', photo, async (words) => {
    const { checkPosePhoto } = await spaceService()
    const checked = await checkPosePhoto(apiConfig, photo.url).catch(() => ({}))
    await patch(photo.id, (item) => ({ ...withDescription(item, words, photo.hint), ...checked, auto: words, sides: undefined }))
  })

  const addChosen = async (photo: PosePhoto, title: string, chosen: Proposal[]) => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const poses = chosen.map((proposal, i) => {
      const number = earlier + i + 1
      return customPose(proposal.id, number === 1 ? title : `${title} ${number}`, proposal.url, photoPoseText(photo), proposal.depth, proposal.figure)
    })
    let setId = ''
    await updatePhotoshoot((current) => {
      const base = activeSet(current) ? current : createSet(current, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
      setId = activeSet(base)!.id
      return addPoses(base, setId, poses)
    })
    const ids = new Set(chosen.map((proposal) => proposal.id))
    await patch(photo.id, (item) => ({ ...item, proposals: item.proposals.map((proposal) => (ids.has(proposal.id) ? { ...proposal, added: true } : proposal)) }))
    // The mannequin is usable at once; its depth map follows through the queue. A 3D body brings its own.
    const flat = poses.filter((pose) => !pose.深度图)
    if (flat.length) void start('pose', (config) => flat.map((pose) => depthJob(setId, pose, photo.aspect, config)))
  }

  const makeAngles = async (photo: PosePhoto, title: string, chosen: Proposal[]) => {
    const poses = chosen.map((proposal, i) => newMyPose(proposal, i ? `${title} ${i + 1}` : title, photo.hint ?? '', photo.cut ? { ...photo, url: proposal.url } : photo))
    await updateMyPoses((list) => [...poses, ...list])
    if (inSpace) await drawAngles(apiConfig, poses.map((pose) => ({ pose, angles: pose.angles[pose.own]?.options[0].depth ? missingAngles(pose) : [...ANGLES] })))
    else await queueAngles(poses.map((pose) => ({ pose, angles: missingAngles(pose) })), startAngles, angleTemplateFor)
  }

  /** The 3D body is the closest to a photo that shows the whole body, so it comes first and once; drawings fill up the rest. */
  const propose = async (photo: PosePhoto, count: number, offset: number) => {
    const wanted = inSpace && !(photo.cut && LOW_POSE.test(photo.hint ?? '')) && (!photo.proposals.some((proposal) => proposal.depth) || (!photo.sides && Boolean(photo.cut || photo.look)))
    // The drawings wait for it, because it also measures where head and legs point.
    const measured = wanted ? await drawPhotoPose(apiConfig, photo) : null
    const drawings = count - (measured ? 1 : 0)
    if (drawings > 0) void start('pose', (config) => proposalJobs(measured ?? photo, drawings, config, offset, templateFor(config)))
  }

  return {
    title: t('从照片提取姿势'),
    text: t('先用几个词描述姿势，再生成白模候选，选出最接近照片的加入选组，随后自动生成对应深度图。描述会成为姿势名称，并写进连拍提示词。照片会发送给当前的生图服务。'),
    dropLabel: t('点击或拖入姿势照片，可多选'),
    loaded,
    read: { fallbackName: t('照片姿势'), onAdd: async (photo) => { await updatePosePhotos((list) => [...list, photo]); void describePhoto(photo) } },
    all: untouched.length > 1 ? { requests: untouched.length * FIRST_PROPOSALS, start: () => void start('pose', (config) => untouched.flatMap((photo) => proposalJobs(photo, FIRST_PROPOSALS, config, 0, templateFor(config)))) } : undefined,
    items: photos.map((photo) => {
      const title = poseTitle(photo.hint, photo.name)
      const drawings = statesOf((target) => target.kind === 'proposal' && target.photoId === photo.id)
      return {
        photo, title,
        pending: [...Array.from({ length: work[photo.id] ?? 0 }, () => 'active' as const), ...drawings],
        describing: isDescribing(work, photo.id),
        addedLabel: t('已加入'),
        addLabel: (n) => t('加入选组并生成深度图（{n}）', { n }),
        onPropose: (count) => void propose(photo, count, drawings.length),
        onAdd: (chosen) => void addChosen(photo, title, chosen),
        extra: { label: (n) => (n && !inSpace ? t('生成 5 个角度（{n} 次请求）', { n: n * (ANGLES.length - 1) }) : t('生成 5 个角度')), missing: inSpace || photo.hint?.trim() ? undefined : t('请先描述姿势（至少选择身体姿势），否则转动角度时人物会站起来。'), done: (proposal) => myPoses.some((pose) => pose.id === proposal.id), onClick: (chosen) => void makeAngles(photo, title, chosen) },
        onRemove: () => void updatePosePhotos((list) => list.filter((item) => item.id !== photo.id)),
        children: (
          <>
            <PoseDescription name={title} value={photo.hint ?? ''} onChange={(hint) => void patch(photo.id, (item) => ({ ...item, hint }))}>
              {canDescribe && <DescribeButton busy={isDescribing(work, photo.id)} filled={Boolean(photo.hint?.trim())} onClick={() => void describePhoto(photo)} />}
            </PoseDescription>
            {photo.cut && <p className="text-xs text-amber-300">{t('照片没有拍到完整的腿。灰色 3D 人体会把看不到的腿放在看得到的腿旁边，请对照照片。5 个角度以选中的白模为准。')}</p>}
            {inSpace && (
              <Select value={photo.look ?? 'auto'} onValueChange={(look) => void patch(photo.id, (item) => ({ ...item, look: look === 'auto' ? undefined : (look as Look), sides: undefined }))}>
                <SelectTrigger className="w-full min-w-0 bg-background" aria-label={t('人物看向哪里')}><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="auto">{t('视线：按照片')}</SelectItem>{LOOKS.map((look) => <SelectItem key={look} value={look}>{lookText(look)}</SelectItem>)}</SelectContent>
              </Select>
            )}
            {inSpace && photo.away && !photo.look && <p className="text-xs text-amber-300">{t('人物没有看镜头。请选择看向画面的哪一侧，再生成候选，头部会随之转动。')}</p>}
            <Select value={photo.angle ?? ANGLES[0]} onValueChange={(angle) => void patch(photo.id, (item) => ({ ...item, angle: angle as Angle }))}>
              <SelectTrigger className="w-full min-w-0 bg-background" aria-label={t('照片的镜头角度')}><SelectValue /></SelectTrigger>
              <SelectContent>{ANGLES.map((angle) => <SelectItem key={angle} value={angle}>{t('照片角度：{angle}', { angle: term(angle) })}</SelectItem>)}</SelectContent>
            </Select>
            {state.sets.length > 1 && (
              <label className="grid gap-2 border-t border-border pt-4 text-sm font-medium">{t('加入哪个选组')}
                <Select value={set?.id} onValueChange={(activeId) => void updatePhotoshoot((current) => ({ ...current, activeId }))}>
                  <SelectTrigger className="w-full min-w-0 bg-background" aria-label={t('加入哪个选组')}><SelectValue /></SelectTrigger>
                  <SelectContent>{state.sets.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} ({item.poses.length})</SelectItem>)}</SelectContent>
                </Select>
              </label>
            )}
          </>
        ),
      }
    }),
  }
}
