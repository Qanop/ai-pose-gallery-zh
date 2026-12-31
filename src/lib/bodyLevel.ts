// A 3D body that was read from a picture taken from above or below can tip over: seen like in the picture it looks right,
// but another camera shows a person who would fall. The image model then adds a leg or a second person as a support.
// What the pose is called says how the body has to be in balance.
import { type BodyCamera, dot, type Vec3 } from '@/lib/bodyCamera'
import type { Joints } from '@/lib/bodyFigure'
import { bodyWords } from '@/lib/poseWords'
import type { PoseItem } from '@/types/gallery'

export type Rest = 'standing' | 'lying'

/** Undefined for sitting, kneeling and unknown poses: their floor is found from the body itself. */
export function restOf({ id, source, 分类, 姿势名称 }: Pick<PoseItem, 'id' | 'source' | '分类' | '姿势名称'>): Rest | undefined {
  if (source === 'custom' || id.startsWith('pair')) return undefined
  const words = bodyWords(id)
  if (words) return /^(?:a )?(?:standing|balancing)/.test(words) ? 'standing' : words.startsWith('lying') ? 'lying' : undefined
  // Half-length drawings: the legs are a guess, and it is a standing one.
  if (id.startsWith('upper')) return /卧|伏|四肢|跪|坐|豹/.test(姿势名称) ? undefined : 'standing'
  return /^(?:站姿|立位)/.test(分类) ? 'standing' : 分类 === '趴卧' ? 'lying' : undefined
}

/** The legs of a half-length drawing are a guess that nothing describes. Told of two feet on the ground, the model drew a third for the lifted one. */
export const feetWords = ({ ankleL, ankleR }: Joints) => (Math.abs(ankleL[1] - ankleR[1]) > 0.15 ? 'The person stands on one straight leg, the other lower leg is bent up behind' : 'Both feet are on the ground')

const deg = (radians: number) => (radians * 180) / Math.PI
const mix = (a: Vec3, b: Vec3, t = 0.5) => a.map((v, i) => v + (b[i] - v) * t) as Vec3

/** The joints when the picture is taken to be tilted this much more. */
export function tipped(joints: Joints, degrees: number): Joints {
  const c = Math.cos((degrees * Math.PI) / 180), s = Math.sin((degrees * Math.PI) / 180)
  return Object.fromEntries(Object.entries(joints).map(([name, [x, y, z]]) => [name, [x, y * c + z * s, z * c - y * s]])) as Joints
}

/** Trunk, head and arms weigh about twice as much as the legs. */
const weight = (j: Joints) => mix(mix(mix(j.hipL, j.hipR), mix(j.shoulderL, j.shoulderR), 0.55), mix(j.kneeL, j.kneeR), 0.35)

/** Feet at about the same height carry the weight together. */
const TOGETHER = 0.12
/** A lying body that is steeper than this, from head to feet, is not lying. */
const STEEP = 25
/** The camera is above a lying body, but not beyond it. */
const FROM_ABOVE = 85

/** How much further the picture was tilted, in degrees. */
export function leanOf(joints: Joints, rest: Rest): number {
  if (rest === 'standing') {
    let lean = 0, now = joints
    // Which foot is the lower one can change on the way.
    for (let i = 0; i < 4; i++) {
      const { ankleL: l, ankleR: r } = now, over = weight(now)
      const foot = Math.abs(l[1] - r[1]) < TOGETHER ? mix(l, r) : l[1] < r[1] ? l : r
      const step = deg(Math.atan2(over[2] - foot[2], over[1] - foot[1]))
      lean += step
      now = tipped(joints, lean)
      if (Math.abs(step) < 1) break
    }
    return lean
  }
  const { ankleL, ankleR } = joints
  const head = mix(joints.earL, joints.earR), hips = mix(joints.hipL, joints.hipR), foot = ankleL[1] < ankleR[1] ? ankleL : ankleR
  const climb = (to: Vec3, from: Vec3) => deg(Math.atan2(to[1] - from[1], Math.hypot(to[0] - from[0], to[2] - from[2])))
  // Raised legs or a raised chest are fine; only a body that is one steep line stands on its toes.
  const parts = [climb(head, hips), climb(hips, ankleL), climb(hips, ankleR)]
  if (Math.min(...parts) < STEEP && Math.max(...parts) > -STEEP) return 0
  const lean = deg(Math.atan(-(head[1] - foot[1]) / (head[2] - foot[2] || -1e-6)))
  return lean < -40 ? FROM_ABOVE : lean
}

/** What can stand in front of a head, as capsules: from joint to joint, that thick. The upper chest belongs to the head's own side. */
const COVERS = (j: Joints): [Vec3, Vec3, number][] => {
  const hips = mix(j.hipL, j.hipR)
  return [
    [hips, mix(hips, mix(j.shoulderL, j.shoulderR), 0.6), 0.13], [j.hipL, j.hipR, 0.12],
    [j.hipL, j.kneeL, 0.08], [j.hipR, j.kneeR, 0.08], [j.kneeL, j.ankleL, 0.055], [j.kneeR, j.ankleR, 0.055],
  ]
}
const HEAD_RADIUS = 0.08

/** The shortest way between a line of sight and a part of the body, looked at in steps of a few centimeters. */
function crosses(from: Vec3, to: Vec3, [a, b, radius]: [Vec3, Vec3, number]): boolean {
  const way = to.map((v, i) => v - from[i]) as Vec3, length = Math.hypot(...way)
  for (let i = 0; i <= 12; i++) {
    const off = mix(a, b, i / 12).map((v, k) => v - from[k]) as Vec3
    const along = dot(off, way) / length
    if (along > 0 && along < length && Math.hypot(...off.map((v, k) => v - (way[k] / length) * along)) < radius) return true
  }
  return false
}

/** The body is between the camera and the head, like in a bridge seen from the feet. */
export function headHidden(joints: Joints, { eye, axes: [right, up] }: BodyCamera): boolean {
  const head = mix(joints.earL, joints.earR), covers = COVERS(joints)
  const at = (x: number, y: number) => head.map((v, i) => v + right[i] * x * HEAD_RADIUS + up[i] * y * HEAD_RADIUS) as Vec3
  const spots = [at(0, 0), at(1, 0), at(-1, 0), at(0, 1), at(0, -1)]
  return spots.filter((spot) => covers.some((part) => crosses(spot, eye, part))).length >= 4
}
