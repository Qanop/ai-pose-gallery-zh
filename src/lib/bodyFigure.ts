// The joints of a 3D body, legs that a photo does not show, and a plain figure drawn from the joints: for the pose card,
// its depth map, the room and other angles. SAM 3D Body cannot read such a figure again without bending its legs.
// Meters, y up, the camera at positive z.
import { add, type BodyCamera, type BodyReading, cross, dot, probePoint, unit, type Vec3 } from '@/lib/bodyCamera'
import type { Pixels } from '@/lib/roomCamera'

/** The colors that the OpenPose drawing gives the joints. */
export const JOINT_COLORS = {
  nose: [255, 0, 0], neck: [255, 85, 0], eyeR: [170, 0, 255], eyeL: [255, 0, 255], earR: [255, 0, 170], earL: [255, 0, 85],
  shoulderR: [255, 170, 0], elbowR: [255, 255, 0], wristR: [170, 255, 0], shoulderL: [85, 255, 0], elbowL: [0, 255, 0], wristL: [0, 255, 85],
  hipR: [0, 255, 170], kneeR: [0, 255, 255], ankleR: [0, 170, 255], hipL: [0, 85, 255], kneeL: [0, 0, 255], ankleL: [85, 0, 255],
} as const satisfies Record<string, Vec3>
export type Joint = keyof typeof JOINT_COLORS
export type Joints = Record<Joint, Vec3>
type Spots = Partial<Record<Joint, [number, number]>>

/** Null when a joint is hidden behind another one in the drawing. */
export function readJoints(front: Spots, side: Spots): Joints | null {
  const joints: Partial<Joints> = {}
  for (const name of Object.keys(JOINT_COLORS) as Joint[]) {
    const [a, b] = [front[name], side[name]]
    if (!a || !b) return null
    joints[name] = probePoint(a, b)
  }
  return joints as Joints
}

/** `knees` and `feet` leave out joints that are hidden. */
export interface BodyEnds { head: Vec3; hips: Vec3; knees: Vec3[]; feet: Vec3[] }

/** The middle of the head and of the hips, also when some joints are hidden in the drawing. */
export function bodyEnds(front: Spots, side: Spots, { min, max }: Pick<BodyReading, 'min' | 'max'>): BodyEnds {
  const seenOf = (...names: Joint[]) => names.flatMap((name) => { const [a, b] = [front[name], side[name]]; return a && b ? [probePoint(a, b)] : [] })
  const middle = (...names: Joint[]) => {
    const seen = seenOf(...names)
    return seen.length ? times(seen.reduce(add), 1 / seen.length) : null
  }
  const hips = middle('hipR', 'hipL') ?? mix(min, max, 0.5)
  const neck = middle('neck') ?? middle('shoulderR', 'shoulderL')
  return { hips, knees: seenOf('kneeR', 'kneeL'), feet: seenOf('ankleR', 'ankleL'), head: middle('earR', 'earL') ?? middle('nose', 'eyeR', 'eyeL') ?? (neck ? add(neck, times(unit(minus(neck, hips)), 0.2)) : [hips[0], max[1] - 0.12, hips[2]]) }
}

const minus = (a: Vec3, b: Vec3) => add(a, times(b, -1))
const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
const mix = (a: Vec3, b: Vec3, t: number) => add(a, times(minus(b, a), t))
const deg = (radians: number) => (radians * 180) / Math.PI
const long = (a: Vec3) => Math.hypot(...a)

/** From the hip joint down to the floor somebody sits on. */
const SEAT = 0.09
/** Steeper than this, the thigh of a sitting person would go through the seat. */
const HANGING = -0.5
const KNEE_WIDTH = 0.12

/**
 * For a photo of a sitting person that ends above the feet. The 3D body gives the leg that the photo does not show a
 * standing pose. That leg gets the pose of the visible one, so both are closed, and on the floor the lower legs lie down.
 * Null when neither thigh can be the visible one.
 */
export function foldHiddenLeg(joints: Joints, onFloor: boolean): Joints | null {
  const thigh = { R: minus(joints.kneeR, joints.hipR), L: minus(joints.kneeL, joints.hipL) }
  const seen = unit(thigh.R)[1] > unit(thigh.L)[1] ? 'R' : 'L'
  const hidden = seen === 'R' ? 'L' : 'R'
  if (unit(thigh[seen])[1] < HANGING) return null
  const bothSeen = unit(thigh[hidden])[1] >= HANGING
  const floor = Math.min(joints.hipR[1], joints.hipL[1]) - SEAT
  const result = { ...joints }

  if (!bothSeen) {
    // Knee beside knee: the hidden one a knee's width next to the visible one, on its own side.
    const across = unit(minus(joints[`hip${hidden}`], joints[`hip${seen}`]))
    const forward = unit(thigh[seen])
    const beside = unit(add(across, times(forward, -dot(across, forward))))
    result[`knee${hidden}`] = add(joints[`knee${seen}`], times(beside, KNEE_WIDTH))
    result[`ankle${hidden}`] = add(result[`knee${hidden}`], minus(joints[`ankle${seen}`], joints[`knee${seen}`]))
  }
  if (onFloor) for (const side of ['R', 'L'] as const) {
    const knee: Vec3 = [...result[`knee${side}`]]
    knee[1] = Math.max(knee[1], floor + 0.05)
    const shin = minus(result[`ankle${side}`], result[`knee${side}`])
    const size = long(shin)
    result[`knee${side}`] = knee
    if (knee[1] + shin[1] >= floor) { result[`ankle${side}`] = add(knee, shin); continue }
    const drop = Math.max(-size, floor + 0.03 - knee[1])
    const along = unit([shin[0], 0, shin[2]])
    result[`ankle${side}`] = add(add(knee, times(along, Math.sqrt(size * size - drop * drop))), [0, drop, 0])
  }
  return result
}

/** Eyes sit a little higher than ears when somebody looks straight ahead. */
const LEVEL_EYES = 12

/** Where the face points: 0 is the camera, 90 the right edge of the picture; and degrees up. */
export function headTurn(joints: Joints): { yaw: number; pitch: number } {
  const look = minus(mix(joints.eyeR, joints.eyeL, 0.5), mix(joints.earR, joints.earL, 0.5))
  return { yaw: deg(Math.atan2(look[0], look[2])), pitch: deg(Math.asin(unit(look)[1])) - LEVEL_EYES }
}

/** Where a person looks, seen from the camera. Pictures show left and right, so there is no doubt about whose left it is. */
export const LOOKS = ['camera', 'left', 'right', 'up', 'down'] as const
export type Look = (typeof LOOKS)[number]
const LOOK_TURN = 28

/** The whole head follows the eyes, because the image models trace a head but mix up left and right in words. */
export function turnHead(joints: Joints, look: Look): Joints {
  const { yaw, pitch } = headTurn(joints)
  const side = look === 'left' ? -1 : look === 'right' ? 1 : 0
  // A head that is turned further already stays as it is.
  const turn = look === 'camera' ? -yaw : side && yaw * side < LOOK_TURN ? side * LOOK_TURN - yaw : 0
  const lift = look === 'up' ? Math.max(0, 22 - pitch) : look === 'down' ? Math.min(0, -25 - pitch) : 0
  if (!turn && !lift) return joints
  const center = mix(joints.earR, joints.earL, 0.5), right = unit(minus(joints.earL, joints.earR))
  const spin = (p: Vec3, axis: Vec3, degrees: number): Vec3 => {
    const a = (degrees * Math.PI) / 180
    return add(add(times(p, Math.cos(a)), times(cross(axis, p), Math.sin(a))), times(axis, dot(axis, p) * (1 - Math.cos(a))))
  }
  const result = { ...joints }
  for (const name of ['nose', 'eyeR', 'eyeL', 'earR', 'earL'] as const) result[name] = add(center, spin(spin(minus(joints[name], center), right, -lift), [0, 1, 0], turn))
  return result
}

// --- words -----------------------------------------------------------------------------------------------------

export interface PoseWords {
  /** True from every angle. */
  head: string
  legs: string
  /** Only true for the camera of the photo. */
  sides: string
}

export function poseWords(joints: Joints, folded: boolean, language: 'zh' | 'en', look?: Look): PoseWords {
  const zh = language === 'zh'
  const { yaw, pitch } = headTurn(joints)
  const edge = (x: number) => (zh ? (x > 0 ? '右' : '左') : x > 0 ? 'right' : 'left')
  const turn = Math.abs(yaw)
  const face = turn < 12 ? (zh ? '脸朝向镜头' : 'face towards the camera')
    : turn < 55 ? (zh ? `头转向画面${edge(yaw)}侧` : `head turned towards the ${edge(yaw)} side of the picture`)
      : turn < 110 ? (zh ? `侧脸朝向画面${edge(yaw)}边` : `face in profile towards the ${edge(yaw)} edge of the picture`)
        : zh ? '脸背对镜头' : 'face turned away from the camera'
  const eyes = !look ? '' : look === 'camera' ? (zh ? '看向镜头' : 'looking into the camera') : zh ? '眼睛看向同一方向，不看镜头' : 'eyes looking the same way, not into the camera'
  const feet = (joints.ankleR[0] + joints.ankleL[0] - joints.hipR[0] - joints.hipL[0]) / 2
  // The lower legs lie on the floor. Without these words the image model likes to raise one knee.
  const low = Math.max(joints.kneeR[1], joints.kneeL[1]) - Math.min(joints.ankleR[1], joints.ankleL[1]) < 0.25
  return {
    head: pitch > 15 ? (zh ? '抬头' : 'head raised') : pitch < -15 ? (zh ? '低头' : 'head lowered') : '',
    legs: !folded ? '' : low
      ? zh ? '双腿并拢，弯向同一侧，双膝相贴，膝盖都低低地靠近地面' : 'both legs closed and folded to the same side, knee touching knee, both knees low near the floor'
      : zh ? '双腿并拢弯曲，膝盖靠在一起' : 'both legs closed and bent, knee beside knee',
    sides: [folded && Math.abs(feet) > 0.12 ? (zh ? `小腿与脚都在画面${edge(feet)}侧` : `both lower legs and feet on the ${edge(feet)} side of the picture`) : '', face, eyes].filter(Boolean).join(zh ? '，' : ', '),
  }
}

export const ARMS = /\b(?:hands?|arms?|elbows?|forearms?|fingers?)\b|手|臂|肘/i
export const HEAD = /\b(?:head|face|facing|looking|eyes|gaze|chin)\b|头|脸|看|视线/i
export const LEGS = /\b(?:legs?|knees?|foot|feet|thighs?|ankles?)\b|腿|膝|脚/i

/** Measured words take the place of what the model guessed about the head and about legs outside the photo. */
export function measuredDescription(description: string, words: PoseWords, separator: string): string {
  const [first, ...parts] = description.split(/[，,、]/).map((part) => part.trim()).filter(Boolean)
  const kept = parts.filter((part) => ARMS.test(part) || !(HEAD.test(part) || (words.legs && LEGS.test(part))))
  return [first, words.legs, ...kept, words.head].filter(Boolean).join(separator)
}

// --- figure ----------------------------------------------------------------------------------------------------

/** A tube with round ends that may be thinner on one side. */
interface Tube { from: Vec3; along: Vec3; size: number; r: number; change: number }
const tube = (from: Vec3, to: Vec3, r: number, end = r): Tube => { const along = minus(to, from); return { from, along, size: dot(along, along) || 1e-9, r, change: end - r } }

function tubes(j: Joints): Tube[] {
  const hips = mix(j.hipR, j.hipL, 0.5), chest = mix(j.shoulderR, j.shoulderL, 0.5), head = mix(j.earR, j.earL, 0.5)
  const across = unit(add(minus(j.shoulderL, j.shoulderR), minus(j.hipL, j.hipR)))
  const chestAhead = unit([-across[2], 0, across[0]])
  const list: Tube[] = []
  for (const side of ['R', 'L'] as const) {
    const [shoulder, elbow, wrist, hip, knee, ankle] = (['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const).map((name) => j[`${name}${side}`])
    const calf = mix(knee, ankle, 0.4), shin = unit(minus(ankle, knee))
    // Feet of a standing leg point forward; on a leg that lies down they continue it.
    const toes = shin[1] < -0.75 ? unit(add(times(chestAhead, 1), [0, -0.25, 0])) : shin
    list.push(
      tube(shoulder, elbow, 0.05, 0.038), tube(elbow, wrist, 0.038, 0.027), tube(wrist, add(wrist, times(unit(minus(wrist, elbow)), 0.12)), 0.026, 0.018),
      tube(hip, knee, 0.085, 0.052), tube(knee, calf, 0.052), tube(calf, ankle, 0.052, 0.034), tube(ankle, add(ankle, times(toes, 0.14)), 0.036, 0.022),
      tube(mix(chest, shoulder, 0.55), mix(hips, hip, 0.75), 0.085, 0.09), tube(mix(chest, shoulder, 0.5), shoulder, 0.06, 0.055),
    )
  }
  const right = unit(minus(j.earL, j.earR))
  const look = minus(mix(j.eyeR, j.eyeL, 0.5), head)
  const upright = unit(cross(unit(add(look, times(right, -dot(look, right)))), right))
  const up = upright[1] < 0 ? times(upright, -1) : upright
  const tilted = unit(add(look, times(right, -dot(look, right))))
  const ahead = unit(add(tilted, times(up, -Math.tan((LEVEL_EYES * Math.PI) / 180))))
  const point = (u: number, f: number) => add(add(head, times(up, u)), times(ahead, f))
  list.push(
    tube(chest, head, 0.05), tube(mix(chest, hips, 0.15), hips, 0.1),
    tube(point(0.05, 0), point(0.05, 0), 0.095), tube(point(0.05, 0.02), point(-0.06, 0.05), 0.085, 0.05), tube(point(0.03, 0.095), point(0, 0.12), 0.008, 0.013),
    ...[j.earR, j.earL].map((ear) => tube(ear, add(ear, times(up, 0.02)), 0.014)),
  )
  return list
}

/** Room around the joints for head, hands and feet. */
const FLESH = 0.12

/** The size of the figure and where its chest points, as they are read from a 3D body. */
export function measureFigure(joints: Joints): BodyReading {
  const parts = tubes(joints)
  const ends = parts.flatMap(({ from, along, r, change }) => [{ p: from, r }, { p: add(from, along), r: r + change }])
  const range = (pick: typeof Math.min, sign: number) => [0, 1, 2].map((i) => pick(...ends.map(({ p, r }) => p[i] + sign * r))) as Vec3
  const across = add(unit(minus(joints.shoulderL, joints.shoulderR)), unit(minus(joints.hipL, joints.hipR)))
  return { tilt: 0, yaw: deg(Math.atan2(-across[2], across[0])), min: range(Math.min, -1), max: range(Math.max, 1) }
}

/** Tubes grow into each other over this distance. */
const SOFT = 0.02

/** The figure from this camera. Without a body the pixel is transparent. `depth` is bright where it is near. */
export function drawFigure(joints: Joints, { eye, axes: [right, up, back], fov }: BodyCamera, width: number, height: number): { figure: Pixels; depth: Pixels; normals: Pixels } {
  const parts = tubes(joints)
  const distance = (x: number, y: number, z: number) => {
    let near = 9
    for (const { from, along, size, r, change } of parts) {
      const a = x - from[0], b = y - from[1], c = z - from[2]
      const t = Math.min(1, Math.max(0, (a * along[0] + b * along[1] + c * along[2]) / size))
      const u = a - along[0] * t, v = b - along[1] * t, w = c - along[2] * t
      const here = Math.sqrt(u * u + v * v + w * w) - r - change * t
      const soft = Math.max(SOFT - Math.abs(near - here), 0) / SOFT
      near = Math.min(near, here) - (soft * soft * SOFT) / 4
    }
    return near
  }
  const { min, max } = measureFigure(joints)
  const center = mix(min, max, 0.5), reach = long(minus(max, min)) / 2 + FLESH / 4
  const toCenter = minus(center, eye)
  const zoom = Math.tan((fov * Math.PI) / 360) / (height / 2)
  const light = unit(add(add(back, up), times(right, 0.5)))
  const figure = new Uint8ClampedArray(width * height * 4), depth = new Uint8ClampedArray(width * height * 4), normals = new Uint8ClampedArray(width * height * 4)
  const away = new Float32Array(width * height)
  let [nearest, farthest] = [Infinity, 0]
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const ray = unit(add(add(times(back, -1), times(right, (i + 0.5 - width / 2) * zoom)), times(up, (height / 2 - j - 0.5) * zoom)))
    // Most pixels miss the sphere around the figure.
    const middle = dot(toCenter, ray), half = reach * reach - (dot(toCenter, toCenter) - middle * middle)
    if (half <= 0 || middle < 0) continue
    const end = middle + Math.sqrt(half)
    let t = Math.max(0.01, middle - Math.sqrt(half)), hit = false
    for (let n = 0; n < 70 && t < end; n++) {
      const near = distance(eye[0] + ray[0] * t, eye[1] + ray[1] * t, eye[2] + ray[2] * t)
      if (near < 0.0015) { hit = true; break }
      t += near
    }
    if (!hit) continue
    const [x, y, z] = add(eye, times(ray, t)), e = 0.002
    const normal = unit([distance(x + e, y, z) - distance(x - e, y, z), distance(x, y + e, z) - distance(x, y - e, z), distance(x, y, z + e) - distance(x, y, z - e)])
    const gray = 75 + 120 * Math.max(0, dot(normal, light))
    const at = j * width + i
    figure.set([gray, gray, gray, 255], at * 4)
    normals.set([...[right, up, back].map((axis) => 127.5 * (1 + dot(normal, axis))), 255], at * 4)
    away[at] = t
    nearest = Math.min(nearest, t); farthest = Math.max(farthest, t)
  }
  away.forEach((t, i) => { const v = t && 255 - (200 * (t - nearest)) / Math.max(farthest - nearest, 1e-6); depth.set([v, v, v, t ? 255 : 0], i * 4) })
  return { figure: { data: figure, width, height }, depth: { data: depth, width, height }, normals: { data: normals, width, height } }
}
