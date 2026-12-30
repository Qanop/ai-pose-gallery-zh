// The new place as the camera of the photo would have seen it: from the same height, with the same tilt and lens, and
// with the person at the same distance. Otherwise people float above the floor or look like giants.
import { type BodyCamera, dot, type Vec3 } from '@/lib/bodyCamera'
import { measureRoom, type RoomMesh, type RoomSpace, roomAxes } from '@/lib/room'
import type { Mask } from '@/lib/swapPicture'
import type { Adjust } from '@/lib/swapPlan'

export interface PhotoView {
  /** Height of the camera above the floor in meters. */
  eye: number
  up: Vec3
  /** Vertical angle of the lens in degrees. */
  fov: number
  /** Where the person is on the floor plan, seen from the camera. */
  person: { x: number; z: number }
  /** False when the photo shows no floor, so height and tilt are a guess. */
  measured: boolean
}

/** Usual for a photo of a person when no floor is in the picture. */
const EYE = 1.35
const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** Looking down this steeply, a camera sees hardly anything but floor. Otherwise it was a bed, a skirt or a table. */
const floorNeeded = (tilt: number) => Math.max(0.05, (tilt - 8) / 50)

/** The camera of a photo from its measured surfaces. */
export function photoView({ positions }: RoomMesh, mask: Mask): PhotoView | null {
  const shape = mask.width / mask.height
  let slope = 0
  for (let i = 0; i < positions.length; i += 3) if (positions[i + 2] < 0) slope = Math.max(slope, Math.abs(positions[i + 1] / positions[i + 2]))
  if (!slope) return null
  const body: Vec3[] = [], around: number[] = []
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i], positions[i + 1], positions[i + 2]]
    if (!(p[2] < 0)) continue
    const px = Math.floor((0.5 + p[0] / -p[2] / slope / shape / 2) * mask.width), py = Math.floor((0.5 - p[1] / -p[2] / slope / 2) * mask.height)
    if (px < 0 || py < 0 || px >= mask.width || py >= mask.height) continue
    const cover = mask.data[py * mask.width + px]
    if (cover > 0.9) body.push(p)
    else if (cover < 0.05) around.push(...p)
  }
  if (body.length < 20) return null
  // Clothes and legs have flat parts too, so the floor is looked for without the person.
  const room = around.length > 3000 ? measureRoom(Float32Array.from(around), mask.width, mask.height) : null
  const trusted = room && floorShare(around, room) > floorNeeded((Math.asin(room.up[2]) * 180) / Math.PI) && lowest(body, room.up) + room.eye < 0.6 ? room : null
  const up: Vec3 = trusted?.up ?? [0, 1, 0]
  const axes = roomAxes(up)
  const along = (k: number) => middle(body.map((p) => axes[0][k] * p[0] + axes[1][k] * p[1] + axes[2][k] * p[2]))
  return { eye: trusted?.eye ?? EYE, up, fov: (2 * Math.atan(slope) * 180) / Math.PI, person: { x: along(0), z: along(2) }, measured: trusted !== null }
}

function floorShare(points: number[], { up, eye }: RoomSpace): number {
  let hits = 0
  for (let i = 0; i < points.length; i += 3) if (Math.abs(up[0] * points[i] + up[1] * points[i + 1] + up[2] * points[i + 2] + eye) < 0.06) hits++
  return (hits * 3) / points.length
}

/** The person has to touch the floor, or nearly: the photo can end above the feet. */
const lowest = (body: Vec3[], up: Vec3) => body.map((p) => dot(up, p)).sort((a, b) => a - b)[Math.floor(body.length * 0.01)]

/** Moving the camera away from where the picture was taken shows more that is not in it. */
const MOVE = 0.6, SIDE = 0.35

/** Stands in the new place with the person on a free part of its floor, as near as possible to where its picture was taken. */
export function swapCamera(place: RoomSpace, { eye, up, fov, person }: PhotoView): BodyCamera {
  let best = { x: 0, z: 0 }, score = Infinity
  for (const [x, z] of place.free) {
    const camera = { x: x - person.x, z: z - person.z }
    // Behind the picture only its edge is missing. In front of it, things nearby would be passed through.
    const value = Math.abs(camera.z) * (camera.z > 0 ? 1 : MOVE) + Math.abs(camera.x) * (1 + SIDE)
    if (value < score) { score = value; best = camera }
  }
  return { eye: [best.x, Math.min(eye, Math.max(place.top - 0.1, 1)), best.z], axes: roomAxes(up), fov }
}

/** How much of the picture the redrawn place fills. */
export const knownShare = (known: Uint8Array) => known.reduce((sum, v) => sum + v, 0) / known.length

export const lookDown = ({ axes }: BodyCamera) => (Math.asin(Math.min(1, Math.max(-1, dot(axes[2], [0, 1, 0])))) * 180) / Math.PI

/** `turn` walks around the person, so they stay on their spot; the other changes move the camera together with the person. */
export function adjustCamera({ eye, axes, fov }: BodyCamera, { x, z }: PhotoView['person'], { height, tilt, turn, distance, side }: Adjust): BodyCamera {
  const [a, b] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180]
  const around = ([px, py, pz]: Vec3): Vec3 => [px * Math.cos(a) + pz * Math.sin(a), py, pz * Math.cos(a) - px * Math.sin(a)]
  const [right, up, back] = axes.map(around)
  // A higher number looks further down.
  const mix = (one: Vec3, two: Vec3, sin: number): Vec3 => one.map((v, i) => v * Math.cos(b) + two[i] * sin) as Vec3
  const [toX, , toZ] = around([x, 0, z])
  const flat = Math.hypot(back[0], back[2]) || 1
  return {
    eye: [eye[0] + x - toX + (back[0] / flat) * distance + right[0] * side, Math.max(0.15, eye[1] + height), eye[2] + z - toZ + (back[2] / flat) * distance + right[2] * side],
    axes: [right, mix(up, back, -Math.sin(b)), mix(back, up, Math.sin(b))],
    fov,
  }
}
