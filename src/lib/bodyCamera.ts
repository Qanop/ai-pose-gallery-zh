// Cameras around a 3D body that SAM 3D Body read from a picture. All lengths are meters, y points up, and the
// origin is the root of the body. "Level" means that the floor is flat; the picture itself may have been taken at a tilt.
import type { Angle } from '@/lib/poseAngles'

export type Vec3 = [number, number, number]
/** Columns are the right, up and back axes of a camera. */
export type Mat3 = [Vec3, Vec3, Vec3]

const rad = (degrees: number) => (degrees * Math.PI) / 180
const deg = (radians: number) => (radians * 180) / Math.PI
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n] }
const turnX = (degrees: number) => ([x, y, z]: Vec3): Vec3 => {
  const c = Math.cos(rad(degrees)), s = Math.sin(rad(degrees))
  return [x, y * c - z * s, y * s + z * c]
}

export function lookAt(eye: Vec3, target: Vec3): Mat3 {
  const back = unit(sub(eye, target))
  const right = unit(cross([0, 1, 0], back))
  return [right, cross(back, right), back]
}

/** x, y, z, w */
export function quaternion([[a, b, c], [d, e, f], [g, h, i]]: Mat3): [number, number, number, number] {
  const w = Math.sqrt(Math.max(0, 1 + a + e + i)) / 2
  const x = Math.sqrt(Math.max(0, 1 + a - e - i)) / 2
  const y = Math.sqrt(Math.max(0, 1 - a + e - i)) / 2
  const z = Math.sqrt(Math.max(0, 1 - a - e + i)) / 2
  // The largest part is exact; the signs of the others follow from it.
  const top = Math.max(w, x, y, z)
  if (top === w) return [(f - h) / (4 * w), (g - c) / (4 * w), (b - d) / (4 * w), w]
  if (top === x) return [x, (b + d) / (4 * x), (g + c) / (4 * x), (f - h) / (4 * x)]
  if (top === y) return [(b + d) / (4 * y), y, (f + h) / (4 * y), (g - c) / (4 * y)]
  return [(g + c) / (4 * z), (f + h) / (4 * z), z, (b - d) / (4 * z)]
}

export interface BodyCamera {
  eye: Vec3
  axes: Mat3
  /** Vertical field of view in degrees. */
  fov: number
}

/** Where a camera sees a point, in pixels, and how large one meter is there. */
export function seenAt({ eye, axes, fov }: BodyCamera, point: Vec3, width: number, height: number): { x: number; y: number; meter: number } {
  const [x, y, z] = axes.map((axis) => dot(axis, [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]))
  const meter = height / 2 / Math.tan((fov * Math.PI) / 360) / Math.max(-z, 0.1)
  return { x: width / 2 + x * meter, y: height / 2 - y * meter, meter }
}

/** What the app has to know about a body to place cameras around it. */
export interface BodyReading {
  /** How far the camera of the picture looked down, in degrees. */
  tilt: number
  /** The turn at which a camera sees the chest from the front. */
  yaw: number
  min: Vec3
  max: Vec3
}

/** Photos from above and below: a first guess, which leanOnFloor() corrects. */
export const photoTilt = (angle?: Angle) => (angle === '俯视' ? 35 : angle === '仰视' ? -15 : 0)

export function orbit(target: Vec3, yaw: number, pitch: number, distance: number, fov: number): BodyCamera {
  const flat = Math.cos(rad(pitch)) * distance
  const eye = add(target, [flat * Math.sin(rad(yaw)), Math.sin(rad(pitch)) * distance, flat * Math.cos(rad(yaw))])
  return { eye, axes: lookAt(eye, target), fov }
}

// --- measuring -------------------------------------------------------------------------------------------------

export const PROBE = { width: 960, height: 1280, distance: 40, fov: 7 } as const
const METERS_PER_PIXEL = (2 * PROBE.distance * Math.tan(rad(PROBE.fov / 2))) / PROBE.height

/** From so far away perspective hardly matters, so positions can be read from the picture. */
export const PROBE_CAMERAS = { front: orbit([0, 0, 0], 0, 0, PROBE.distance, PROBE.fov), side: orbit([0, 0, 0], 90, 0, PROBE.distance, PROBE.fov) }

/** Where something is, from its places in the front and the side view. */
export const probePoint = (front: [number, number], side: [number, number]): Vec3 =>
  [(front[0] - PROBE.width / 2) * METERS_PER_PIXEL, (PROBE.height / 2 - front[1]) * METERS_PER_PIXEL, -(side[0] - PROBE.width / 2) * METERS_PER_PIXEL]

export interface Dots { shoulderR?: [number, number]; shoulderL?: [number, number]; hipR?: [number, number]; hipL?: [number, number] }
export interface PixelBox { left: number; top: number; right: number; bottom: number }

/** The colors that the OpenPose drawing gives these joints. */
export const DOT_COLORS: Record<keyof Dots, Vec3> = { shoulderR: [255, 170, 0], shoulderL: [85, 255, 0], hipR: [0, 255, 170], hipL: [0, 85, 255] }

/** Which way the chest points, from the joints seen from the front and from the side. */
export function facing(front: Dots, side: Dots): number {
  let x = 0, z = 0
  for (const [r, l] of [['shoulderR', 'shoulderL'], ['hipR', 'hipL']] as const) {
    const [fr, fl, sr, sl] = [front[r], front[l], side[r], side[l]]
    if (!fr || !fl || !sr || !sl) continue
    const across = unit([fl[0] - fr[0], 0, sr[0] - sl[0]])
    x += across[0]
    z += across[2]
  }
  return x || z ? deg(Math.atan2(-z, x)) : 0
}

export function readBody(tilt: number, dots: { front: Dots; side: Dots }, boxes: { front: PixelBox; side: PixelBox }): BodyReading {
  const x = (px: number) => (px - PROBE.width / 2) * METERS_PER_PIXEL
  const y = (px: number) => (PROBE.height / 2 - px) * METERS_PER_PIXEL
  const { front, side } = boxes
  // Seen from the right side of the picture, far away is to the right.
  return {
    tilt, yaw: facing(dots.front, dots.side),
    min: [x(front.left), y(Math.max(front.bottom, side.bottom)), -x(side.right)],
    max: [x(front.right), y(Math.min(front.top, side.top)), -x(side.left)],
  }
}

/** Shorter supports, like the feet of a standing person, say nothing reliable about the floor. */
const SHORTEST_SUPPORT = 0.35
const MOST_LEAN = 35

/**
 * How much further the picture was tilted, in degrees. A body at rest touches the floor on both sides of its center
 * of mass, for example with the seat and the heels, so the line between these points is the floor.
 * `outline` has the lowest pixel of every column in the side view (-1 for none), `middle` the column of the center of mass.
 */
export function leanOnFloor(outline: number[], middle: number): number {
  const hull: [number, number][] = []
  outline.forEach((y, x) => {
    if (y < 0) return
    while (hull.length > 1) {
      const [[ax, ay], [bx, by]] = hull.slice(-2)
      if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) break
      hull.pop()
    }
    hull.push([x, y])
  })
  const at = hull.findIndex(([x]) => x > middle)
  if (at < 1) return 0
  const [[ax, ay], [bx, by]] = [hull[at - 1], hull[at]]
  if (Math.hypot(bx - ax, by - ay) * METERS_PER_PIXEL < SHORTEST_SUPPORT) return 0
  const lean = deg(Math.atan2(ay - by, bx - ax))
  return Math.abs(lean) > MOST_LEAN ? 0 : lean
}

// --- the five angles -------------------------------------------------------------------------------------------

interface View { yaw: number; pitch: number; distance: number }

/** The first one is the usual view; the others are real alternatives: another height, or the other side. */
const VIEWS: Record<Angle, [View, View, View]> = {
  正面: [{ yaw: 0, pitch: 0, distance: 4 }, { yaw: -15, pitch: 5, distance: 4 }, { yaw: 15, pitch: 5, distance: 4 }],
  俯视: [{ yaw: 0, pitch: 32, distance: 2.6 }, { yaw: -25, pitch: 32, distance: 2.6 }, { yaw: 15, pitch: 48, distance: 2.6 }],
  仰视: [{ yaw: 0, pitch: -25, distance: 2.2 }, { yaw: -25, pitch: -25, distance: 2.2 }, { yaw: 25, pitch: -25, distance: 2.2 }],
  侧面: [{ yaw: -90, pitch: 0, distance: 4 }, { yaw: 90, pitch: 0, distance: 4 }, { yaw: -110, pitch: 0, distance: 4 }],
  斜侧: [{ yaw: -45, pitch: 5, distance: 4 }, { yaw: 45, pitch: 5, distance: 4 }, { yaw: -30, pitch: 5, distance: 4 }],
}
/** A camera cannot be lower than this above the floor. */
const LOWEST = 0.08

export function angleCamera(body: BodyReading, angle: Angle, option: number): BodyCamera {
  const views = VIEWS[angle]
  const view = views[option % views.length]
  // After the three views, further options turn a little more.
  const extra = Math.floor(option / views.length) * 8
  const center: Vec3 = [(body.min[0] + body.max[0]) / 2, (body.min[1] + body.max[1]) / 2, (body.min[2] + body.max[2]) / 2]
  const lowest = deg(Math.asin(Math.max(-1, Math.min(0, (body.min[1] + LOWEST - center[1]) / view.distance))))
  const size = Math.hypot(...sub(body.max, body.min))
  return orbit(center, body.yaw + view.yaw + extra, Math.max(view.pitch, lowest), view.distance, Math.min(100, 2 * deg(Math.atan((size * 0.62) / view.distance))))
}

// --- ComfyUI ---------------------------------------------------------------------------------------------------

type Workflow = Record<string, { class_type: string; inputs: Record<string, unknown> }>

const STYLES = {
  mesh: { 'render_style': 'mesh', 'render_style.shader': 'default', 'render_style.opacity': 1, 'render_style.person_palette_falloff': 1, 'render_style.region': 'full_body' },
  depth: { 'render_style': 'mesh', 'render_style.shader': 'depth', 'render_style.opacity': 1, 'render_style.person_palette_falloff': 1, 'render_style.region': 'full_body' },
  normals: { 'render_style': 'mesh', 'render_style.shader': 'normals', 'render_style.opacity': 1, 'render_style.person_palette_falloff': 1, 'render_style.region': 'full_body' },
  dots: {
    'render_style': 'openpose_2d', 'render_style.marker_radius_px': 8, 'render_style.stick_width_px': 1, 'render_style.limb_alpha': 0,
    'render_style.face_style': 'disabled', 'render_style.hand_style': 'disabled', 'render_style.person_palette_falloff': 1,
  },
}

export const BODY_LOADER = { node: 'SAM3DBody_Loader', input: 'model_file', file: 'sam_3d_body_dinov3_bf16.safetensors' } as const

export interface BodyRender {
  camera: BodyCamera
  width: number
  height: number
  style?: keyof typeof STYLES
  /** An uploaded picture behind the body; white without one. */
  background?: string
}

/** One workflow for any number of pictures of one body. The result of each comes from the node with its name. */
export function bodyWorkflow(image: string, tilt: number, renders: Record<string, BodyRender>): Workflow {
  const level = turnX(tilt)
  const workflow: Workflow = {
    image: { class_type: 'LoadImage', inputs: { image } },
    model: { class_type: BODY_LOADER.node, inputs: { [BODY_LOADER.input]: BODY_LOADER.file } },
    body: { class_type: 'SAM3DBody_Predict', inputs: { sam3d_body_model: ['model', 0], image: ['image', 0], run_hand_refinement: true, fov: 0, batch_size: 1 } },
  }
  for (const [name, { camera, width, height, style = 'mesh', background }] of Object.entries(renders)) {
    const [px, py, pz] = level(camera.eye)
    const [x, y, z, w] = quaternion(camera.axes.map(level) as Mat3)
    workflow[`${name}-camera`] = {
      class_type: 'CreateCameraInfo',
      inputs: {
        'mode': 'quaternion', 'mode.position_x': px, 'mode.position_y': py, 'mode.position_z': pz,
        'mode.quat_x': x, 'mode.quat_y': y, 'mode.quat_z': z, 'mode.quat_w': w,
        'target_x': 0, 'target_y': 0, 'target_z': 0, 'roll': 0, 'fov': camera.fov, 'zoom': 1, 'camera_type': 'perspective',
      },
    }
    if (style === 'mesh') {
      workflow[`${name}-back`] = background
        ? { class_type: 'LoadImage', inputs: { image: background } }
        : { class_type: 'EmptyImage', inputs: { width, height, batch_size: 1, color: 0xffffff } }
    }
    workflow[`${name}-render`] = {
      class_type: 'SAM3DBody_Render',
      inputs: { pose_data: ['body', 0], width, height, camera_info: [`${name}-camera`, 0], ...STYLES[style], ...(style === 'mesh' && { background: [`${name}-back`, 0] }) },
    }
    workflow[name] = { class_type: 'PreviewImage', inputs: { images: [`${name}-render`, 0] } }
  }
  return workflow
}
