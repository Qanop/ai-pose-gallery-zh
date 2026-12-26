// Own poses with the five camera angles of the pose library: one angle comes from the photo, the others are generated.
import type { Joints } from '@/lib/bodyFigure'
import { ANGLES } from '@/api/gallery'
import { customPose, type GenerationJob, MANNEQUIN_STYLE_IMAGE, type PhotoAspect, type PhotoshootState, type Proposal, proposalConfig, subjectRecipe } from '@/lib/photoshoot'
import { fillSlots, POSE_SLOT, type PromptFamily, promptFamily } from '@/lib/shotPrompt'
import type { ApiConfig, PoseItem } from '@/types/gallery'

export type Angle = (typeof ANGLES)[number]

interface AngleOptions {
  /** Every image made for this angle; the first one is chosen until the user picks another. */
  options: Proposal[]
  chosen: string
}

export interface MyPose {
  id: string
  name: string
  description: string
  aspect: PhotoAspect
  /** The camera angle of the photo. */
  own: Angle
  /** The other views are made from the photo: a photo shows how far limbs reach, a line drawing does not. */
  photo: string
  /** Joints of a figure that is drawn instead of the 3D body. */
  figure?: Joints
  angles: Partial<Record<Angle, AngleOptions>>
}

export const MORE_OPTIONS = 2
export const VIEW_SLOT = '{view}'

// The word camera would put one in the picture.
const VIEWS: Record<Angle, Record<PromptFamily, string>> = {
  正面: {
    flux: 'Front view: seen straight from the front at chest height. The chest and both shoulders face the viewer.',
    default: '正面平视：镜头在人物正前方、与胸部同高，胸口与双肩朝向镜头',
  },
  俯视: {
    flux: 'High view: seen from high above, looking steeply down. The top of the head and the shoulders are near and big, the legs are further away and short, the feet are small.',
    default: '高角度俯视：镜头在人物上方向下拍，头顶与肩膀更近更大，腿更远更短，脚很小',
  },
  仰视: {
    flux: 'Low view: seen from the ground in front of the feet, looking up. The feet and knees are near and big, the head is far away and small, the underside of the chin is visible.',
    default: '低角度仰视：镜头贴近地面向上拍，脚与膝盖更近更大，头更远更小，能看到下巴底部',
  },
  侧面: {
    flux: 'Side view: the figure is turned to the right by 90 degrees and seen exactly in profile. The nose, chest, knees and toes point to the right edge of the picture, the back points to the left edge. The body is narrow from the side, one shoulder hides the other. Legs that point to the viewer in the photo now point to the right side of the picture in full length.',
    default: '正侧面：人物朝向画面右侧，鼻尖、胸口、膝盖与脚尖都指向右边，后背在左边；照片中朝向镜头的腿，现在完整地伸向画面右侧',
  },
  斜侧: {
    flux: 'Three-quarter view: the figure is turned halfway to the right. The chest, head, knees and toes point to the lower right corner of the picture. The near shoulder and near hip are in front and bigger, the far shoulder and far hip are partly hidden behind the body. Legs that point to the viewer in the photo now point to the lower right in full length.',
    default: '四分之三侧面：人物向画面右侧转约 45 度，胸口、膝盖与脚尖指向右下方，近侧的肩与胯更大，远侧的部分被身体挡住；照片中朝向镜头的腿，现在完整地伸向右下方',
  },
}

const TEMPLATES: Record<PromptFamily, string> = {
  flux: [
    'Convert this photo into a clean black line drawing of a faceless jointed artist mannequin on a pure white background, seen from another side.',
    VIEW_SLOT,
    'The pose does not change, only the point of view moves around the person. Both arms and both legs are complete, full body in frame.',
    `About the pose: ${POSE_SLOT}.`,
    'The mannequin has a smooth blank head without face or hair, ball joints at shoulders, elbows, wrists, knees and ankles, and a smooth featureless bare plastic body with bare feet.',
    'Remove the hair, clothes, jacket, skirt, socks, shoes, floor and room. No shading, no text.',
  ].join('\n'),
  default: [
    '请把图2照片中人物的姿势重建为一张姿势参考白模图，但换成另一个镜头角度。',
    '• 画风：图1只提供画风，即纯白背景、干净的黑色线稿、带球形关节、没有五官的人体模型。不要采用图1的姿势和镜头角度。',
    `• 镜头角度：${VIEW_SLOT}。`,
    '• 姿势：与图2是同一瞬间的同一个姿势，关节弯曲、躯干扭转、手脚位置都不变，左右不要镜像，只有镜头移动。双臂与双腿完整，全身入镜。',
    `• 姿势补充说明（以此为准）：${POSE_SLOT}`,
    '• 忽略人物的身份、五官、发型、服装、道具与背景，模型表面光滑、没有细节。',
    '只输出一张图，不要网格、文字、阴影或水印。',
  ].join('\n'),
}

export const angleTemplate = (family: PromptFamily) => TEMPLATES[family]

/**
 * FLUX.2 traces lines, so a drawing that was bent into perspective before keeps the pose better than any description.
 * Told about the view, it stands a sitting figure up; it must only hear that the sizes are right.
 */
const BENT_TEMPLATE = (sizes: string) => [
  'Trace image 1 as a clean black line drawing of a faceless jointed artist mannequin.',
  `Every line stays where it is: the outline of the head, both shoulders, elbows, hands, hips, knees and feet are in exactly the same places and have the same size as in image 1. ${sizes}`,
  'Only the lines become clean, even and smooth.',
  'Ball joints at shoulders, elbows, wrists, knees and ankles, smooth blank head. Pure white background, exactly two arms and two legs. No shading, no floor, no text.',
].join('\n')

const BENT_SIZES: Partial<Record<Angle, string>> = {
  俯视: 'The big head and the small feet are right, they come from the high point of view.',
  仰视: 'The small head and the big feet are right, they come from the low point of view.',
}

/** The mannequin of the photo in the perspective of a high and a low camera, once per BEND_STRENGTHS. */
export type BentPoses = Partial<Record<Angle, string[]>>

/** The first image gets the middle one; more options are clearly weaker or stronger. */
export const BEND_STRENGTHS = [1, 1.5, 0.6] as const

/** Views from below fail when they are made from the photo. From above both ways work, so the options take turns. */
function bentDrawing(angle: Angle, index: number, bent: BentPoses): string | undefined {
  const drawings = bent[angle]
  if (!drawings?.length) return undefined
  if (angle === '仰视') return drawings[index % drawings.length]
  return index % 2 ? undefined : drawings[(index / 2) % drawings.length]
}

/** Bending only works from a level camera. */
export const canBend = (pose: MyPose) => pose.own !== '俯视' && pose.own !== '仰视'

export const chosenImage = (pose: MyPose, angle: Angle) => {
  const slot = pose.angles[angle]
  return slot?.options.find((option) => option.id === slot.chosen) ?? slot?.options[0]
}

export function newMyPose(proposal: Proposal, name: string, description: string, photo: { url: string; aspect: PhotoAspect; angle?: Angle }): MyPose {
  const own = photo.angle ?? '正面'
  const image = { id: proposal.id, url: proposal.url, depth: proposal.depth }
  return { id: proposal.id, name, description, aspect: photo.aspect, own, photo: photo.url, ...(proposal.figure && { figure: proposal.figure }), angles: { [own]: { options: [image], chosen: image.id } } }
}

/** Jobs for one angle. Every option is made a little differently, so they are real alternatives. */
export function angleJobs(pose: MyPose, angle: Angle, count: number, config: ApiConfig, bent: BentPoses = {}, template?: string): GenerationJob[] {
  const family = promptFamily(config)
  const first = pose.angles[angle]?.options.length ?? 0
  return Array.from({ length: count }, (_, i) => {
    const redraw = family === 'flux' ? bentDrawing(angle, first + i, bent) : undefined
    return {
      label: pose.name,
      recipe: subjectRecipe(redraw ?? pose.photo, family === 'flux' ? undefined : MANNEQUIN_STYLE_IMAGE),
      prompt: fillSlots(redraw ? BENT_TEMPLATE(BENT_SIZES[angle]!) : template ?? angleTemplate(family), { [POSE_SLOT]: pose.description, [VIEW_SLOT]: VIEWS[angle][family] }),
      config: proposalConfig(config, pose.aspect),
      target: { kind: 'angle', poseId: pose.id, angle },
    }
  })
}

export const missingAngles = (pose: MyPose) => ANGLES.filter((angle) => !pose.angles[angle]?.options.length)

export function addAngleOption(pose: MyPose, angle: Angle, option: Proposal, choose = false): MyPose {
  const slot = pose.angles[angle]
  const options = [...(slot?.options ?? []), option]
  return { ...pose, angles: { ...pose.angles, [angle]: { options, chosen: choose || !slot?.options.length ? option.id : slot.chosen } } }
}

/** The angle of the photo keeps the id of its proposal, which may be in a group already. */
export const anglePoseId = (pose: MyPose, angle: Angle) => (angle === pose.own ? pose.id : `${pose.id}:${angle}`)

/** The chosen images as poses for a group, in the order of the library. */
export function anglePoses(pose: MyPose, angles: readonly Angle[] = ANGLES): PoseItem[] {
  return angles.flatMap((angle) => {
    const image = chosenImage(pose, angle)
    return image ? [{ ...customPose(anglePoseId(pose, angle), pose.name, image.url, pose.description, image.depth, image.id === pose.id ? pose.figure : undefined), 角度: angle }] : []
  })
}

/** Another image for an angle also replaces it in the groups, together with its depth map if there is one. */
export function replacePoseImage(state: PhotoshootState, poseId: string, url: string, depth?: string): PhotoshootState {
  if (!state.sets.some((set) => set.poses.some((pose) => pose.id === poseId))) return state
  return {
    ...state,
    sets: state.sets.map((set) => ({ ...set, poses: set.poses.map((pose) => (pose.id === poseId ? { ...pose, 原图: url, 缩略图: url, 深度图: depth, fromBody: depth !== undefined, figure: undefined, useDepth: Boolean(depth && pose.useDepth) } : pose)) })),
  }
}
