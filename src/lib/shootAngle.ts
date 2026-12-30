// Another camera for a finished photo. It walks around the person on a sphere and can change its lens. The measured surfaces
// show what it would see; only what was hidden from the first camera has to be drawn.
import { type BodyCamera, dot, type Mat3, seenAt, type Vec3 } from '@/lib/bodyCamera'
import type { Box } from '@/lib/editPicture'
import { fillGaps, knownPixels, type Pixels, redrawRoom } from '@/lib/roomCamera'
import { measureRoom, type RoomMesh, type RoomSpace, roomAxes } from '@/lib/room'
import type { Mask } from '@/lib/swapPicture'

export interface ShootAngle {
  /** Degrees around the person; a positive number moves the camera to the right. */
  turn: number
  /** Degrees up; the camera keeps looking at the person. */
  rise: number
  /** Focal length in millimeters on full frame. 0 is the lens of the photo. */
  lens: number
  /** Another lens moves the camera too, so the person stays as large as they are. */
  follow: boolean
  /** Looks to the side or up, as a share of the picture. */
  side: number
  lift: number
}
export const SAME_ANGLE: ShootAngle = { turn: 0, rise: 0, lens: 0, follow: false, side: 0, lift: 0 }
export const MOST_TURN = 60, MOST_RISE = 50, LEAST_RISE = -30

export interface PhotoSpace { room: RoomSpace; /** What the camera looks at, in room coordinates. */ center: Vec3; lens: number }

/** Half of the diagonal of a full frame sensor. */
const HALF = 21.63
export const lensOf = (fov: number, shape: number) => HALF / (Math.tan((fov * Math.PI) / 360) * Math.hypot(1, shape))
export const fovOf = (lens: number, shape: number) => (Math.atan(HALF / lens / Math.hypot(1, shape)) * 360) / Math.PI

const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** Floor, lens and distance of the photo. Without a person the camera turns around what is in the middle. */
export function photoSpace({ positions }: RoomMesh, mask: Mask | null, width: number, height: number): PhotoSpace | null {
  let slope = 0
  for (let i = 0; i < positions.length; i += 3) if (positions[i + 2] < 0) slope = Math.max(slope, Math.abs(positions[i + 1] / positions[i + 2]))
  if (!slope) return null
  const subject: Vec3[] = [], around: number[] = [], shape = width / height
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i], positions[i + 1], positions[i + 2]]
    if (!(p[2] < 0)) continue
    const u = 0.5 + p[0] / -p[2] / slope / shape / 2, v = 0.5 - p[1] / -p[2] / slope / 2
    const cover = mask ? mask.data[Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.floor(u * mask.width)))] : Math.hypot(u - 0.5, v - 0.5) < 0.12 ? 1 : 0
    if (cover > 0.9) subject.push(p)
    else if (cover < 0.05) around.push(...p)
  }
  if (subject.length < 20) return null
  const found = around.length > 3000 ? measureRoom(Float32Array.from(around), width, height) : null
  const room: RoomSpace = found ?? { width, height, focal: height / 2 / slope, up: [0, 1, 0], eye: 1.35, depth: 4, top: 4, free: [[0, -2]] }
  const axes = roomAxes(room.up)
  const placed = subject.map((p) => [0, 1, 2].map((k) => axes[0][k] * p[0] + axes[1][k] * p[1] + axes[2][k] * p[2]))
  return { room, center: [middle(placed.map((p) => p[0])), middle(placed.map((p) => p[1])) + room.eye, middle(placed.map((p) => p[2]))], lens: lensOf((2 * Math.atan(slope) * 180) / Math.PI, shape) }
}

const turned = ([x, y, z]: Vec3, a: number): Vec3 => [x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a)]
/** Around any axis. */
const rolled = (v: Vec3, k: Vec3, a: number): Vec3 => {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c)
  return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d]
}

const tilted = (axes: Mat3, about: Vec3, a: number) => axes.map((axis) => rolled(axis, about, a)) as Mat3

export function angledCamera({ room, center, lens }: PhotoSpace, { turn, rise, lens: chosen, follow, side, lift }: ShootAngle, shape: number): BodyCamera {
  const now = chosen || lens, zoom = now / lens, a = (turn * Math.PI) / 180
  const first = roomAxes(room.up).map((axis) => turned(axis, a)) as Mat3
  const arm = turned([-center[0], room.eye - center[1], -center[2]], a)
  const at = (degrees: number) => rolled(arm, first[0], (-degrees * Math.PI) / 180).map((v, k) => center[k] + v) as Vec3
  // The camera stays above the floor.
  let used = rise
  while (used < 0 && at(used)[1] < 0.12) used++
  let eye = at(used), axes = tilted(first, first[0], (-used * Math.PI) / 180)
  // The person stays where they are in the picture: another lens steps back in a straight line, or turns towards them.
  const seen = axes.map((axis) => dot(axis, center.map((v, k) => v - eye[k]) as Vec3))
  if (follow) eye = eye.map((v, k) => v - axes[2][k] * seen[2] * (zoom - 1)) as Vec3
  const [toX, toY] = follow ? [0, 0] : [seen[0], seen[1]].map((v) => { const tan = v / -seen[2]; return Math.atan(tan) - Math.atan(tan / zoom) })
  const fov = fovOf(now, shape), half = Math.tan((fov * Math.PI) / 360)
  axes = tilted(axes, axes[1], -toX - Math.atan(side * 2 * half * shape))
  axes = tilted(axes, axes[0], toY + Math.atan(lift * 2 * half))
  return { eye, axes, fov }
}

/** Only another lens from the same place: a cut of the photo, or more around it. Null when the camera moves. */
export function lensFrame({ room, center, lens }: PhotoSpace, { turn, rise, lens: chosen, follow, side, lift }: ShootAngle, width: number, height: number): Box | null {
  if (turn || rise || (follow && chosen && chosen !== lens)) return null
  const zoom = (chosen || lens) / lens, camera = angledCamera({ room, center, lens }, SAME_ANGLE, width / height)
  const at = seenAt(camera, center, width, height)
  const w = width / zoom, h = height / zoom
  return { x: Math.round(at.x - at.x / zoom + side * w), y: Math.round(at.y - at.y / zoom - lift * h), width: Math.round(w), height: Math.round(h) }
}

/** The photo as surfaces, the person apart from the place. */
export interface PhotoScene { /** Of the measured photo. */ size: { width: number; height: number }; space: PhotoSpace; person: RoomMesh | null; place: RoomMesh; /** Where the photo shows something so far away that it has no surface, such as the sky. */ far: Uint8Array }

/** More than this share of sky, and the photo was taken outdoors. */
export const isOutdoors = ({ far }: PhotoScene) => far.reduce((sum, v) => sum + v, 0) / far.length > 0.06

export function photoScene(mesh: RoomMesh, mask: Mask | null, photo: Pixels): PhotoScene | null {
  const { width, height } = photo, space = photoSpace(mesh, mask, width, height)
  if (!space) return null
  const { positions, triangles } = mesh
  const seen = redrawRoom(mesh, photo, space.room, angledCamera(space, SAME_ANGLE, width / height), width, height, false)
  const empty = new Uint8ClampedArray(seen.data.length)
  for (let i = 3; i < empty.length; i += 4) empty[i] = seen.data[i] ? 0 : 255
  // The gaps along outlines are narrow and no sky.
  const far = knownPixels({ data: empty, width, height }, Math.round(Math.max(width, height) * 0.012))
  if (!mask) return { size: { width, height }, space, person: null, place: mesh, far }
  const lens = (space.room.focal * mask.height) / space.room.height
  const inside = new Uint8Array(positions.length / 3)
  for (let i = 0; i < inside.length; i++) {
    const [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
    const px = Math.floor(mask.width / 2 + (x / -z) * lens), py = Math.floor(mask.height / 2 - (y / -z) * lens)
    if (px >= 0 && py >= 0 && px < mask.width && py < mask.height) inside[i] = mask.data[py * mask.width + px] > 0.5 ? 1 : 0
  }
  const own: number[] = [], rest: number[] = []
  for (let t = 0; t < triangles.length; t += 3) {
    const count = inside[triangles[t]] + inside[triangles[t + 1]] + inside[triangles[t + 2]]
    if (count === 3) own.push(triangles[t], triangles[t + 1], triangles[t + 2])
    else if (!count) rest.push(triangles[t], triangles[t + 1], triangles[t + 2])
  }
  // Without the points of the person, their clothes are not taken for floor.
  const others = positions.map((v, i) => (inside[Math.floor(i / 3)] ? 0 : v))
  return { size: { width, height }, space, person: { positions, triangles: Uint32Array.from(own) }, place: { positions: others, triangles: Uint32Array.from(rest) }, far }
}

/** Closes holes up to twice the radius without making the shape larger. */
function closed(shape: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const grow = (from: Uint8Array, value: number) => { const data = new Uint8ClampedArray(from.length * 4); for (let i = 0; i < from.length; i++) data[i * 4 + 3] = from[i] === value ? 0 : 255; return knownPixels({ data, width, height }, radius) }
  // Growing the shape is the same as shrinking what is around it.
  const around = grow(shape, 1), wide = around.map((v) => 1 - v)
  const data = new Uint8ClampedArray(wide.length * 4)
  for (let i = 0; i < wide.length; i++) data[i * 4 + 3] = wide[i] * 255
  return knownPixels({ data, width, height }, radius).map((v, i) => v | shape[i])
}

/** Repeated floor looks right from above. Lower, its distortion looks like an object. */
const FLOOR_FROM = 0.8

/** The photo as the other camera sees it, with soft colors where the photo shows nothing. `photo` may be smaller than the one that was measured. */
export function viewPhoto({ space, person, place, far }: PhotoScene, photo: Pixels, angle: ShootAngle, full: { width: number; height: number }): Pixels {
  const { width, height } = photo, camera = angledCamera(space, angle, width / height)
  const seen = redrawRoom(place, photo, space.room, camera, width, height, camera.eye[1] > FLOOR_FROM)
  const first = roomAxes(space.room.up)
  // From this camera to the room, and from there to the first one.
  const back = [0, 1, 2].map((i) => [0, 1, 2].map((k) => dot([first[0][i], first[1][i], first[2][i]], [camera.axes[k][0], camera.axes[k][1], camera.axes[k][2]]))) as Mat3
  const [focal, old, scale] = [height / 2 / Math.tan((camera.fov * Math.PI) / 360), (space.room.focal * height) / space.room.height, full.width / width]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x
    if (seen.data[at * 4 + 3]) continue
    const ray: Vec3 = [(x - width / 2) / focal, (height / 2 - y) / focal, -1], [u, v, w] = back.map((row) => dot(row, ray))
    if (w > -0.05) continue
    const px = Math.round(width / 2 - (u / w) * old), py = Math.round(height / 2 + (v / w) * old)
    if (px < 0 || py < 0 || px >= width || py >= height || !far[Math.min(full.height - 1, Math.round(py * scale)) * full.width + Math.min(full.width - 1, Math.round(px * scale))]) continue
    for (let k = 0; k < 4; k++) seen.data[at * 4 + k] = photo.data[(py * width + px) * 4 + k]
  }
  const long = Math.max(width, height)
  const picture = fillGaps(seen, knownPixels(seen, Math.max(1, Math.round(long / 500))))
  if (!person) return picture
  const own = redrawRoom(person, photo, space.room, camera, width, height, false)
  const known = Uint8Array.from({ length: width * height }, (_, i) => (own.data[i * 4 + 3] ? 1 : 0))
  const shape = closed(known, width, height, Math.round(long * 0.02)), body = fillGaps(own, known)
  for (let i = 0; i < shape.length; i++) if (shape[i]) for (let k = 0; k < 3; k++) picture.data[i * 4 + k] = body.data[i * 4 + k]
  return picture
}
