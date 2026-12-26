// The space of a scene, measured by MoGe 2 from one picture: where the floor is, how far things are, and where a
// person fits. Lengths are meters. In room coordinates the camera stands at the origin of the floor plan: x to the
// right, y up from the floor, z towards the viewer, so everything in the picture has a negative z.
import { add, type BodyCamera, type BodyReading, cross, dot, type Mat3, unit, type Vec3 } from '@/lib/bodyCamera'

export interface Spot { x: number; z: number }

export interface RoomSpace {
  /** Size of the measured picture in pixels. */
  width: number
  height: number
  /** Focal length in pixels of that picture. */
  focal: number
  /** How high the camera is above the floor. */
  eye: number
  /** The up direction as the camera sees it. */
  up: Vec3
  /** How far the measured floor reaches, and the height of the highest point. */
  depth: number
  top: number
  /** Middle points of floor cells with free space around them. */
  free: [number, number][]
}

export interface RoomMesh { positions: Float32Array; triangles: Uint32Array }

/** The surfaces of a GLB file with one mesh, as ComfyUI writes it. */
export function readGlb(file: ArrayBuffer): RoomMesh {
  const view = new DataView(file)
  const length = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length)))
  const { attributes, indices } = json.meshes[0].primitives[0]
  const part = (id: number, size: number) => {
    const accessor = json.accessors[id]
    const start = 20 + length + 8 + (json.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    return file.slice(start, start + accessor.count * size)
  }
  const SHORT = 5123
  const short = json.accessors[indices].componentType === SHORT
  const corners = part(indices, short ? 2 : 4)
  return { positions: new Float32Array(part(attributes.POSITION, 12)), triangles: short ? Uint32Array.from(new Uint16Array(corners)) : new Uint32Array(corners) }
}

/** Always the same sequence, so the same picture gives the same floor. */
function randomizer(seed = 1) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
}

const TRIES = 2500
/** A floor may lean by this much in the picture before it counts as a wall or a ramp. */
const LEVEL = 0.75
const FLOOR_THICKNESS = 0.03

function findFloor(points: Float32Array): { up: Vec3; eye: number } | null {
  const count = points.length / 3
  const at = (i: number): Vec3 => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
  const random = randomizer()
  const step = Math.max(1, Math.floor(count / 9000)) * 3
  let best: { up: Vec3; eye: number } | null = null
  let most = 0
  for (let n = 0; n < TRIES; n++) {
    const [a, b, c] = [at(Math.floor(random() * count)), at(Math.floor(random() * count)), at(Math.floor(random() * count))]
    const side = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])
    if (Math.hypot(...side) < 1e-6) continue
    let up = unit(side)
    if (up[1] < 0) up = [-up[0], -up[1], -up[2]]
    const eye = -dot(up, a)
    if (up[1] < LEVEL || eye < 0.2) continue
    let hits = 0
    for (let i = 0; i < points.length; i += step) if (Math.abs(up[0] * points[i] + up[1] * points[i + 1] + up[2] * points[i + 2] + eye) < FLOOR_THICKNESS) hits++
    // A table top is flat too. The floor is the lowest large surface, so a higher camera counts more.
    if (hits * Math.sqrt(eye) > most) { most = hits * Math.sqrt(eye); best = { up, eye } }
  }
  return best && most > (points.length / step) * 0.03 ? best : null
}

/** The camera of the picture in room coordinates. */
export function roomAxes(up: Vec3): Mat3 {
  const back = unit([-up[2] * up[0], -up[2] * up[1], 1 - up[2] * up[2]])
  const right = cross(up, back)
  return [0, 1, 2].map((i) => [right[i], up[i], back[i]]) as Mat3
}

const CELL = 0.2
/** Space that stays free around a standing person. */
const CLEARANCE = 0.4

export function measureRoom(points: Float32Array, width: number, height: number): RoomSpace | null {
  const floor = findFloor(points)
  if (!floor) return null
  const axes = roomAxes(floor.up)
  let slope = 0, depth = 0, top = 0
  const ground = new Map<string, number>(), blocked = new Set<string>()
  const key = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`
  for (let i = 0; i < points.length; i += 3) {
    const [px, py, pz] = [points[i], points[i + 1], points[i + 2]]
    if (!(pz < 0)) continue
    slope = Math.max(slope, Math.abs(py / pz))
    const [x, y, z] = [0, 1, 2].map((k) => axes[0][k] * px + axes[1][k] * py + axes[2][k] * pz)
    const above = y + floor.eye
    top = Math.max(top, above)
    if (Math.abs(above) < 0.06) {
      ground.set(key(x, z), (ground.get(key(x, z)) ?? 0) + 1)
      depth = Math.max(depth, -z)
    } else if (above > 0.12 && above < 1.9) blocked.add(key(x, z))
  }
  const reach = Math.ceil(CLEARANCE / CELL)
  const free: [number, number][] = []
  for (const cell of ground.keys()) {
    const [cx, cz] = cell.split(',').map(Number)
    let clear = !blocked.has(cell)
    for (let dx = -reach; clear && dx <= reach; dx++) for (let dz = -reach; clear && dz <= reach; dz++) if (Math.hypot(dx, dz) * CELL <= CLEARANCE && blocked.has(`${cx + dx},${cz + dz}`)) clear = false
    // Nothing may stand between the camera and the person.
    const steps = Math.floor(Math.hypot(cx, cz))
    for (let s = 1; clear && s < steps; s++) if (blocked.has(`${Math.round((cx * s) / steps)},${Math.round((cz * s) / steps)}`)) clear = false
    if (clear) free.push([Math.round(cx * CELL * 10) / 10, Math.round(cz * CELL * 10) / 10])
  }
  return { width, height, focal: height / 2 / slope, eye: floor.eye, up: floor.up, depth, top, free }
}

/** Where a point of the room is in the picture, in pixels. */
export function project(room: RoomSpace, point: Vec3): [number, number] {
  const axes = roomAxes(room.up)
  const seen: Vec3 = [point[0], point[1] - room.eye, point[2]]
  const [x, y, z] = axes.map((axis) => dot(axis, seen))
  return [room.width / 2 + (x / -z) * room.focal, room.height / 2 - (y / -z) * room.focal]
}

/** The point of the floor under a pixel. Null above the horizon. */
export function floorAt(room: RoomSpace, px: number, py: number): Spot | null {
  const axes = roomAxes(room.up)
  const ray: Vec3 = [(px - room.width / 2) / room.focal, (room.height / 2 - py) / room.focal, -1]
  const [x, y, z] = [0, 1, 2].map((k) => axes[0][k] * ray[0] + axes[1][k] * ray[1] + axes[2][k] * ray[2])
  return y < -0.02 ? { x: (x * room.eye) / -y, z: (z * room.eye) / -y } : null
}

const SHAPE = 3 / 4
/** The part of the final picture that the person fills at most. */
const FILL = 0.72

/** Closer than this, a camera at eye level looks down on a sitting person too steeply. */
const NEAR = 2.8

/** The free spot that shows the whole body and a good part of the room. `size` is its height, `reach` how far it comes towards the camera. */
export function bestSpot(room: RoomSpace, size = 1.7, reach = 0.2): Spot {
  const wanted = Math.max(size / (0.62 * (room.height / room.focal)), NEAR)
  let best: Spot = { x: 0, z: -wanted }
  let score = Infinity
  for (const [x, z] of room.free) {
    const [px] = project(room, [x, 0, z])
    const [, feet] = project(room, [x, 0, Math.min(z + reach, -0.5)])
    const [, head] = project(room, [x, size, z])
    // The feet need some floor under them, and the picture has to be as wide as the crop.
    if (feet > room.height * 0.95 || head < room.height * 0.02) continue
    const off = Math.abs(px / room.width - 0.5)
    const value = Math.abs(-z - wanted) + off * 2.5
    if (value < score) { score = value; best = { x, z } }
  }
  return best
}

export interface Placement {
  /** The camera of the room, in the coordinates of the body. */
  camera: BodyCamera
  /** The part of the picture that is used, as shares of its width and height. */
  crop: { x: number; y: number; width: number; height: number }
}

/** A camera of the room in the coordinates of a body that stands on `spot` and faces the camera of the scene picture. */
export function seenFrom(body: BodyReading, spot: Spot, camera: BodyCamera): BodyCamera {
  const turn = Math.atan2(-spot.x, -spot.z)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  // In its own picture the body is seen along z, so the line to the camera becomes the z axis.
  const toBody = ([x, y, z]: Vec3): Vec3 => [x * c - z * s, y, x * s + z * c]
  const middle: Vec3 = [(body.min[0] + body.max[0]) / 2, body.min[1], (body.min[2] + body.max[2]) / 2]
  const [x, y, z] = camera.eye
  return { eye: add(middle, toBody([x - spot.x, y, z - spot.z])), axes: camera.axes.map((axis) => toBody(axis)) as Mat3, fov: camera.fov }
}

/** Puts a body on the floor, turned to the camera as in its own picture, and chooses the part of the room to show. */
export function placeBody(room: RoomSpace, body: BodyReading, spot: Spot): Placement {
  const camera = seenFrom(body, spot, { eye: [0, room.eye, 0], axes: roomAxes(room.up), fov: (2 * Math.atan(room.height / 2 / room.focal) * 180) / Math.PI })

  // The corners of the box around the body, as the camera sees them.
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n): [number, number] => {
    const corner: Vec3 = [n & 1 ? body.max[0] : body.min[0], n & 2 ? body.max[1] : body.min[1], n & 4 ? body.max[2] : body.min[2]]
    const seen: Vec3 = [corner[0] - camera.eye[0], corner[1] - camera.eye[1], corner[2] - camera.eye[2]]
    const [x, y, z] = camera.axes.map((axis) => dot(axis, seen))
    const near = Math.min(z, -0.1)
    return [room.width / 2 + (x / -near) * room.focal, room.height / 2 - (y / -near) * room.focal]
  })
  const [left, right] = [Math.min(...corners.map(([x]) => x)), Math.max(...corners.map(([x]) => x))]
  const [topmost, bottom] = [Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([, y]) => y))]
  const largest = Math.min(room.height, room.width / SHAPE)
  // Below half of the picture the background would get too blurry.
  const height = Math.min(largest, Math.max((bottom - topmost) / FILL, (right - left) / 0.85 / SHAPE, largest * 0.5))
  const width = height * SHAPE
  const clamp = (value: number, max: number) => Math.min(Math.max(0, value), max)
  return {
    camera,
    crop: {
      x: clamp((left + right) / 2 - width / 2, room.width - width) / room.width,
      y: clamp(bottom + height * 0.1 - height, room.height - height) / room.height,
      width: width / room.width, height: height / room.height,
    },
  }
}

// --- ComfyUI ---------------------------------------------------------------------------------------------------

export const ROOM_LOADER = { node: 'LoadMoGeModel', input: 'model_name', file: 'moge_2_vitl_normal_fp16.safetensors' } as const

export const roomWorkflow = (image: string) => ({
  image: { class_type: 'LoadImage', inputs: { image } },
  model: { class_type: ROOM_LOADER.node, inputs: { [ROOM_LOADER.input]: ROOM_LOADER.file } },
  space: { class_type: 'MoGeInference', inputs: { moge_model: ['model', 0], image: ['image', 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 1, force_projection: true, apply_mask: true, refine_steps: 0 } },
  mesh: { class_type: 'MoGePointMapToMesh', inputs: { moge_geometry: ['space', 0], batch_index: 0, decimation: 4, discontinuity_threshold: 0.04, texture: false } },
  room: { class_type: 'SaveGLB', inputs: { mesh: ['mesh', 0], filename_prefix: 'pose_studio/room' } },
})
