// Something that was picked up from a photo stands somewhere else. On the floor its size follows from the distance, and
// what is nearer to the camera hides it.
import { measureRoom, type RoomMesh } from '@/lib/room'
import { blurMask, type Mask, resizeMask } from '@/lib/swapPicture'

/** `floor`: things get smaller towards the horizon. `near` turns the way below the horizon, as a share of the picture, into 1 / meters. */
export interface Ground { horizon: number; near: number }
/** Meters from the camera for every cell. Floor and sky are Infinity: they hide nothing. */
export interface Depths { data: Float32Array; width: number; height: number }

/** `depth`: what is nearer hides it. `paint`: only what was painted. */
export type Order = 'depth' | 'front' | 'paint'
export interface Spot {
  /** Middle of its lower edge, as shares of the picture. */
  x: number
  foot: number
  /** Its own size next to the one in the photo; distance comes on top. */
  scale: number
  /** The size follows the distance. */
  follow: boolean
  angle: number
  flip: boolean
  order: Order
  /** 1 when missing. */
  alpha?: number
}
/** Where it was, as shares of the picture, and which sides the photo cuts off. */
export interface Home { x: number; y: number; width: number; height: number; cut: { left: boolean; right: boolean; bottom: boolean } }

/** Higher up, a small step would be a hundred meters. */
const LEAST = 0.02
export const canFollow = (home: Home, { horizon }: Ground) => home.y + home.height > horizon + LEAST * 2
export const startSpot = (home: Home, ground: Ground): Spot => ({ x: home.x + home.width / 2, foot: home.y + home.height, scale: 1, follow: canFollow(home, ground), angle: 0, flip: false, order: 'depth' })

/** Size next to the one in the photo. */
export const sizeAt = (home: Home, { horizon }: Ground, { foot, scale, follow }: Spot) => (follow ? (scale * (foot - horizon)) / (home.y + home.height - horizon) : scale)
export const metersAt = ({ horizon, near }: Ground, foot: number) => (foot > horizon + LEAST / 2 ? 1 / (near * (foot - horizon)) : Infinity)

/** Keeps it in the picture, below the horizon, and with cut off sides at the edge. */
export function settle(home: Home, ground: Ground, spot: Spot): Spot {
  const next = { ...spot, x: Math.min(1.2, Math.max(-0.2, spot.x)), scale: Math.min(8, Math.max(0.05, spot.scale)) }
  next.foot = Math.min(1.6, Math.max(next.follow ? ground.horizon + LEAST : 0.02, next.foot))
  // Whoever paints what is in front hides the cut themselves.
  if (next.order === 'paint' || next.angle) return next
  if (home.cut.bottom) next.foot = Math.max(1, next.foot)
  const half = (home.width * sizeAt(home, ground, next)) / 2
  const [left, right] = next.flip ? [home.cut.right, home.cut.left] : [home.cut.left, home.cut.right]
  if (left && !right) next.x = Math.min(half, next.x)
  if (right && !left) next.x = Math.max(1 - half, next.x)
  return next
}
export const shift = (home: Home, ground: Ground, spot: Spot, dx: number, dy: number) => settle(home, ground, { ...spot, x: spot.x + dx, foot: spot.foot + dy })
/** Along the line to the camera, so it stays where it is between left and right. */
export const goTo = (home: Home, ground: Ground, spot: Spot, meters: number) => settle(home, ground, { ...spot, foot: ground.horizon + 1 / (ground.near * meters) })
/** Switching between the two ways changes nothing on the picture. */
export function setFollow(home: Home, ground: Ground, spot: Spot, follow: boolean): Spot {
  if (follow === spot.follow || (follow && !canFollow(home, ground))) return spot
  const foot = follow ? Math.max(ground.horizon + LEAST, spot.foot) : spot.foot, now = sizeAt(home, ground, spot)
  return settle(home, ground, { ...spot, foot, follow, scale: follow ? now / sizeAt(home, ground, { ...spot, foot, scale: 1, follow: true }) : now })
}

/** Without a measured floor: a usual photo of a standing person. */
export const USUAL_GROUND: Ground = { horizon: 0.42, near: 0.75 }

/** The floor of a photo from its measured surfaces. */
export function readGround({ positions }: RoomMesh, width: number, height: number): { ground: Ground | null; depths: Depths } {
  let slope = 0
  for (let i = 0; i < positions.length; i += 3) if (positions[i + 2] < 0) slope = Math.max(slope, Math.abs(positions[i + 1] / positions[i + 2]))
  const room = measureRoom(positions, width, height)
  const long = 256, w = Math.max(1, Math.round((width * long) / Math.max(width, height))), h = Math.max(1, Math.round((height * long) / Math.max(width, height)))
  const near = new Float32Array(w * h), floor = new Uint8Array(w * h)
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]]
    if (!(z < 0)) continue
    const px = Math.floor((0.5 + x / -z / slope / (width / height) / 2) * w), py = Math.floor((0.5 - y / -z / slope / 2) * h)
    if (px < 0 || py < 0 || px >= w || py >= h) continue
    const at = py * w + px
    if (near[at] && near[at] <= -z) continue
    near[at] = -z
    floor[at] = room && Math.abs(room.up[0] * x + room.up[1] * y + room.up[2] * z + room.eye) < 0.05 + -z * 0.012 ? 1 : 0
  }
  const data = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let at = y * w + x
    // Points are not in every cell; what is far from all of them is sky.
    if (!near[at]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && near[(y + dy) * w + x + dx]) { at = (y + dy) * w + x + dx; break }
    data[y * w + x] = near[at] && !floor[at] ? near[at] : Infinity
  }
  const depths = { data, width: w, height: h }
  if (!room || room.up[1] < 0.3) return { ground: null, depths }
  return { ground: { horizon: 0.5 - room.up[2] / room.up[1] / 2 / slope, near: (room.up[1] * 2 * slope) / room.eye }, depths }
}

/** A thing on the floor is as thick as this, so what stands right beside its feet is not in front of it. */
const THICK = 0.25
/** What stands between the camera and something at this distance. Null when nothing does. */
export function inFront({ data, width, height }: Depths, meters: number): Mask | null {
  const limit = meters - THICK - meters * 0.04, found = Float32Array.from(data, (v) => (v < limit ? 1 : 0))
  if (!found.some(Boolean)) return null
  // Rounds the steps between the cells.
  const big = resizeMask({ data: found, width, height }, width * 4, height * 4), soft = blurMask(big, 3)
  return { ...soft, data: soft.data.map((v) => Math.min(1, Math.max(0, (v - 0.35) / 0.3))) }
}

/** The box around it, and which edges of the photo it touches. Null when there is nothing. */
export function homeOf({ data, width, height }: Mask): Home | null {
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[y * width + x] > 0.4) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  if (right < 0) return null
  const edge = Math.max(2, Math.round(Math.max(width, height) * 0.006))
  return { x: left / width, y: top / height, width: (right - left + 1) / width, height: (bottom - top + 1) / height, cut: { left: left < edge, right: right >= width - edge, bottom: bottom >= height - edge } }
}

/** Between strokes and inside a circle counts as painted: whatever has paint on both sides, across and up and down. */
export function enclosed({ data, width, height }: Mask): Mask {
  const across = new Uint8Array(data.length), out = new Float32Array(data.length)
  for (let y = 0; y < height; y++) {
    let first = -1, last = -1
    for (let x = 0; x < width; x++) if (data[y * width + x] > 0.2) { if (first < 0) first = x; last = x }
    if (first >= 0) across.fill(1, y * width + first, y * width + last + 1)
  }
  for (let x = 0; x < width; x++) {
    let first = -1, last = -1
    for (let y = 0; y < height; y++) if (data[y * width + x] > 0.2) { if (first < 0) first = y; last = y }
    if (first >= 0) for (let y = first; y <= last; y++) out[y * width + x] = across[y * width + x]
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], data[i])
  return { data: out, width, height }
}

/** The part of the photo to draw new. A cover with the outline of a person makes the model draw a person again, so it is a round shape; it goes on below the feet, where the reflection is. `room` around it is a share of the long side. */
export function coverOf(mask: Mask, room: number): Mask {
  const { width, height } = mask, long = Math.max(width, height), home = homeOf(mask)
  const hard = ({ data }: Mask, over: number): Mask => ({ data: Float32Array.from(data, (v) => (v > over ? 1 : 0)), width, height })
  const wide = hard(blurMask(hard(mask, 0.2), long * room), 0.2)
  if (!home) return wide
  const { data } = wide, low = Math.round((home.y + home.height * 0.8) * height), drop = Math.round(home.height * 0.18 * height)
  for (let x = 0; x < width; x++) for (let y = height - 1; y >= low; y--) if (data[y * width + x]) { for (let k = 1; k <= drop && y + k < height; k++) data[(y + k) * width + x] = 1; break }
  return hard(blurMask(enclosed(wide), long * 0.02), 0.3)
}
