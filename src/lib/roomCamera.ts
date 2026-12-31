// The measured scene from another camera: higher or lower than the one that took the picture. The picture is laid
// over the measured surfaces and drawn again. What the first camera could not see stays empty, for the image model to fill.
import { type BodyCamera, type BodyReading, cross, dot, lookAt, type Mat3, unit, type Vec3 } from '@/lib/bodyCamera'
import { type PoseView, SAME_VIEW } from '@/lib/poseView'
import { floorAt, project, roomAxes, type RoomMesh, type RoomSpace, type Spot } from '@/lib/room'

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

export const HIGH_ANGLE = '俯视'
export const LOW_ANGLE = '仰视'
export type SteepAngle = typeof HIGH_ANGLE | typeof LOW_ANGLE
export const isSteep = (angle: string): angle is SteepAngle => angle === HIGH_ANGLE || angle === LOW_ANGLE

const HIGH = 32
const LOW = -18
const LOWEST_EYE = 0.3
const CEILING_GAP = 0.15
/** The part of the picture that the person fills. */
const FILL = 0.66
const SHAPE = 3 / 4
/** Sizes in steps, so poses that are about as large share one view of the room. */
const STEP = 0.3
const inSteps = (size: number) => Math.ceil(size / STEP - 0.01) * STEP

/**
 * Above or below the person, on the same line as the first camera, so most of what it sees was in the picture. In room
 * coordinates. A chosen view moves it on from there, or from the height of the first camera.
 */
export function steepCamera(room: RoomSpace, angle: string, spot: Spot, body: BodyReading, { turn, rise }: PoseView = SAME_VIEW): BodyCamera {
  const [w, h, d] = [0, 1, 2].map((i) => body.max[i] - body.min[i])
  const size = inSteps(h)
  // From above, a body that lies towards the camera takes up height in the picture too.
  const needed = inSteps(Math.max(h, w / SHAPE, h * 0.8 + d * 0.6)) / FILL
  const lens = room.height / 2 / room.focal
  const distance = Math.max(angle === HIGH_ANGLE ? 2.6 : 2.4, needed / 2 / lens)
  const target: Vec3 = [spot.x, size / 2, spot.z]
  const highest = Math.max(room.top - CEILING_GAP, room.eye + 0.6)
  const level = (Math.atan2(room.eye - target[1], Math.hypot(spot.x, spot.z) || 1) * 180) / Math.PI
  const pitch = (Math.min(85, (angle === HIGH_ANGLE ? HIGH : angle === LOW_ANGLE ? LOW : level) + rise) * Math.PI) / 180
  const y = Math.min(highest, Math.max(LOWEST_EYE, target[1] + Math.sin(pitch) * distance))
  const flat = Math.hypot(spot.x, spot.z) || 1
  const away = Math.sqrt(Math.max(0.5, distance ** 2 - (y - target[1]) ** 2)) / flat
  const [ox, oz, a] = [-spot.x * away, -spot.z * away, (turn * Math.PI) / 180]
  const eye: Vec3 = [spot.x + ox * Math.cos(a) + oz * Math.sin(a), y, spot.z + oz * Math.cos(a) - ox * Math.sin(a)]
  // Closer than twice the lens of the picture, the room would get too blurry.
  const half = Math.max(lens / 2, Math.min(lens, needed / 2 / distance))
  return { eye, axes: lookAt(eye, target), fov: (2 * Math.atan(half) * 180) / Math.PI }
}

/** Triangles that are seen this much larger than in the picture have no detail left. */
const MOST_STRETCH = 5
/** Smaller cosine between a surface and the first camera: it was only grazed, so the picture says little about it. */
const GRAZING = 0.06

/** `picture` as seen by `camera`. Alpha is 0 where the picture shows nothing. */
export function redrawRoom({ positions, triangles }: RoomMesh, picture: Pixels, room: RoomSpace, camera: BodyCamera, width: number, height: number, moreFloor = true): Pixels {
  const count = positions.length / 3
  const first = roomAxes(room.up)
  // From the first camera to room coordinates to the new camera, in one matrix and one shift.
  const turn = camera.axes.map((axis) => first.map((old) => dot(axis, old))) as Mat3
  const shift = camera.axes.map((axis) => dot(axis, [-camera.eye[0], room.eye - camera.eye[1], -camera.eye[2]]))
  const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360)
  const sx = new Float32Array(count), sy = new Float32Array(count), near = new Float32Array(count)
  const u = new Float32Array(count), v = new Float32Array(count)
  const lens = (room.focal * picture.height) / room.height
  for (let i = 0; i < count; i++) {
    const p: Vec3 = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
    const x = dot(turn[0], p) + shift[0], y = dot(turn[1], p) + shift[1], z = dot(turn[2], p) + shift[2]
    near[i] = z < -0.15 ? -1 / z : 0
    sx[i] = width / 2 + x * near[i] * focal
    sy[i] = height / 2 - y * near[i] * focal
    u[i] = picture.width / 2 + (p[0] / -p[2]) * lens
    v[i] = picture.height / 2 - (p[1] / -p[2]) * lens
  }

  const data = new Uint8ClampedArray(width * height * 4)
  const closest = new Float32Array(width * height)
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]]
    if (!near[a] || !near[b] || !near[c]) continue
    const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a])
    const before = (u[b] - u[a]) * (v[c] - v[a]) - (u[c] - u[a]) * (v[b] - v[a])
    // The other sign means the back of a surface.
    if (!area || area * before <= 0 || Math.abs(area) > Math.abs(before) * MOST_STRETCH ** 2) continue
    const pa: Vec3 = [positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]]
    const side = (k: number): Vec3 => [positions[k * 3] - pa[0], positions[k * 3 + 1] - pa[1], positions[k * 3 + 2] - pa[2]]
    if (Math.abs(dot(unit(cross(side(b), side(c))), unit(pa))) < GRAZING) continue
    const x0 = Math.max(0, Math.ceil(Math.min(sx[a], sx[b], sx[c]))), x1 = Math.min(width - 1, Math.floor(Math.max(sx[a], sx[b], sx[c])))
    const y0 = Math.max(0, Math.ceil(Math.min(sy[a], sy[b], sy[c]))), y1 = Math.min(height - 1, Math.floor(Math.max(sy[a], sy[b], sy[c])))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const wb = ((x - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (y - sy[a])) / area
      const wc = ((sx[b] - sx[a]) * (y - sy[a]) - (x - sx[a]) * (sy[b] - sy[a])) / area
      const wa = 1 - wb - wc
      if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue
      const depth = wa * near[a] + wb * near[b] + wc * near[c]
      const at = y * width + x
      if (depth <= closest[at]) continue
      closest[at] = depth
      // Both cameras have a perspective: distances to the first one count too.
      const [ga, gb, gc] = [wa * near[a] * -positions[a * 3 + 2], wb * near[b] * -positions[b * 3 + 2], wc * near[c] * -positions[c * 3 + 2]]
      const all = ga + gb + gc
      copyPixel(picture, (ga * u[a] + gb * u[b] + gc * u[c]) / all, (ga * v[a] + gb * v[b] + gc * v[c]) / all, data, at)
    }
  }
  if (moreFloor) layFloor({ data, width, height }, picture, positions, room, camera)
  return { data, width, height }
}

function copyPixel(picture: Pixels, x: number, y: number, to: Uint8ClampedArray, at: number) {
  const px = Math.min(picture.width - 1.001, Math.max(0, x)), py = Math.min(picture.height - 1.001, Math.max(0, y))
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy
  const from = (iy * picture.width + ix) * 4, below = from + picture.width * 4
  for (let k = 0; k < 3; k++) {
    to[at * 4 + k] = (picture.data[from + k] * (1 - fx) + picture.data[from + 4 + k] * fx) * (1 - fy) + (picture.data[below + k] * (1 - fx) + picture.data[below + 4 + k] * fx) * fy
  }
  to[at * 4 + 3] = 255
}

/** Always between 0 and `length`. */
const wrap = (value: number, length: number) => ((value % length) + length) % length
/** How much of the visible floor is repeated, in meters. */
const FLOOR_REPEAT = 1.2
/** Boards do not go on across the edge of a repeat. This much stays empty on both sides, so the image model joins them. */
const SEAM = 0.07
const FLOOR_CELL = 8

/**
 * The picture ends in front of the first camera, but a new camera also sees the floor there. The visible floor is
 * repeated there, so the image model sees boards or tiles in the right direction and perspective and joins them.
 */
function layFloor(seen: Pixels, picture: Pixels, positions: Float32Array, room: RoomSpace, camera: BodyCamera) {
  const scale = picture.height / room.height
  const columns = Math.ceil(picture.width / FLOOR_CELL)
  const floor = new Uint8Array(columns * Math.ceil(picture.height / FLOOR_CELL))
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i], positions[i + 1], positions[i + 2]]
    if (Math.abs(dot(room.up, p) + room.eye) > 0.06) continue
    const x = picture.width / 2 + (p[0] / -p[2]) * room.focal * scale, y = picture.height / 2 - (p[1] / -p[2]) * room.focal * scale
    if (x >= 0 && y >= 0 && x < picture.width && y < picture.height) floor[Math.floor(y / FLOOR_CELL) * columns + Math.floor(x / FLOOR_CELL)] = 1
  }
  const edge = floorAt(room, room.width / 2, room.height * 0.985)
  if (!edge) return
  const { width, height, data } = seen
  const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x
    if (data[at * 4 + 3]) continue
    const ray = [(x - width / 2) / focal, (height / 2 - y) / focal, -1]
    const [dx, dy, dz] = [0, 1, 2].map((i) => camera.axes[0][i] * ray[0] + camera.axes[1][i] * ray[1] + camera.axes[2][i] * ray[2])
    if (dy > -0.01) continue
    const far = -camera.eye[1] / dy
    const [fx, fz] = [camera.eye[0] + dx * far, camera.eye[2] + dz * far]
    // Only the part that lies before the picture; elsewhere something stood in front of the floor.
    if (fz <= edge.z) continue
    const along = wrap(fz - edge.z, FLOOR_REPEAT)
    if (Math.min(along, FLOOR_REPEAT - along) < SEAM) continue
    const z = edge.z - FLOOR_REPEAT + along
    const side = ((room.width / 2 / room.focal) * -z) * 0.97
    const [px, py] = project(room, [wrap(fx + side, 2 * side) - side, 0, z])
    const cell = Math.floor((py * scale) / FLOOR_CELL) * columns + Math.floor((px * scale) / FLOOR_CELL)
    if (floor[cell]) copyPixel(picture, px * scale, py * scale, data, at)
  }
}

/** Where the picture still shows something after its ragged edges are cut away by `margin` pixels. */
export function knownPixels({ data, width, height }: Pixels, margin: number): Uint8Array {
  let known = new Uint8Array(width * height)
  for (let i = 0; i < known.length; i++) known[i] = data[i * 4 + 3] ? 1 : 0
  for (const step of [1, width]) {
    const next = new Uint8Array(known.length)
    const line = step === 1 ? width : height
    for (let i = 0; i < known.length; i++) {
      const place = step === 1 ? i % width : Math.floor(i / width)
      let all = known[i]
      for (let k = 1; all && k <= margin; k++) {
        // The edge of the picture itself is no hole.
        if (place - k >= 0) all &= known[i - k * step]
        if (place + k < line) all &= known[i + k * step]
      }
      next[i] = all
    }
    known = next
  }
  return known
}

/** Fills the empty places with the colors around them, soft like fog, so nothing in them looks like an object. */
export function fillGaps({ data, width, height }: Pixels, known: Uint8Array): Pixels {
  interface Level { width: number; height: number; color: Float32Array; weight: Float32Array }
  const levels: Level[] = [{ width, height, color: new Float32Array(width * height * 3), weight: Float32Array.from(known) }]
  for (let i = 0; i < known.length; i++) if (known[i]) for (let k = 0; k < 3; k++) levels[0].color[i * 3 + k] = data[i * 4 + k]
  // Down: every level holds the mean of the known pixels below it.
  while (levels.at(-1)!.width > 1 || levels.at(-1)!.height > 1) {
    const from = levels.at(-1)!
    const next: Level = { width: Math.ceil(from.width / 2), height: Math.ceil(from.height / 2), color: new Float32Array(0), weight: new Float32Array(0) }
    next.color = new Float32Array(next.width * next.height * 3)
    next.weight = new Float32Array(next.width * next.height)
    for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
      const i = y * from.width + x, j = (y >> 1) * next.width + (x >> 1)
      if (!from.weight[i]) continue
      next.weight[j]++
      for (let k = 0; k < 3; k++) next.color[j * 3 + k] += from.color[i * 3 + k]
    }
    for (let j = 0; j < next.weight.length; j++) if (next.weight[j]) { for (let k = 0; k < 3; k++) next.color[j * 3 + k] /= next.weight[j]; next.weight[j] = 1 }
    levels.push(next)
  }
  // Up: empty places take the smooth color of the level above.
  for (let l = levels.length - 2; l >= 0; l--) {
    const [here, above] = [levels[l], levels[l + 1]]
    for (let y = 0; y < here.height; y++) for (let x = 0; x < here.width; x++) {
      const i = y * here.width + x
      if (here.weight[i]) continue
      const ax = Math.max(0, Math.min(above.width - 1, (x - 0.5) / 2)), ay = Math.max(0, Math.min(above.height - 1, (y - 0.5) / 2))
      const x0 = Math.floor(ax), y0 = Math.floor(ay), x1 = Math.min(above.width - 1, x0 + 1), y1 = Math.min(above.height - 1, y0 + 1)
      const fx = ax - x0, fy = ay - y0
      for (let k = 0; k < 3; k++) {
        const at = (cx: number, cy: number) => above.color[(cy * above.width + cx) * 3 + k]
        here.color[i * 3 + k] = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy
      }
    }
  }
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < known.length; i++) { for (let k = 0; k < 3; k++) out[i * 4 + k] = levels[0].color[i * 3 + k]; out[i * 4 + 3] = 255 }
  return { data: out, width, height }
}

/** FLUX.2 draws what the first camera did not see. It works on one picture only: with the scene as a second one it goes back to that camera. */
export const FILL_PROMPT = `Restore this damaged photo of a real place. Some parts are smeared and blurry because they were lost.
Make every smeared part sharp again as the simplest continuation of what is directly next to it: the floor goes on with the same boards or tiles in the same perspective up to the lower edge, walls and ceiling go on, a piece of furniture that is cut off is completed.
Add no new objects and no decoration. Where it is unclear what was there, continue the floor or the wall.
Everything that is sharp stays exactly where it is, same camera, same perspective, same light.
A finished sharp photo of the empty place. No people.`
