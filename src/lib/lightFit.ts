// Where the light of a photo comes from, calculated: surfaces that face it are brighter than the ones that look away.
import type { Pixels } from '@/lib/roomCamera'

/** Part of a picture, 0 to 1. */
export interface FaceBox { left: number; top: number; right: number; bottom: number }

export interface LightFit {
  /** Degrees around the person seen from above: 0 is the camera, 90 the right edge of the picture, 180 behind. */
  side: number
  /** Degrees above the face; negative is below. */
  height: number
  /** How much brighter the side towards the light is than the one away from it, in stops. */
  stops: number
  /** Part of the brightness differences on the face that the direction explains; low means flat or patchy light. */
  fit: number
}

const LINEAR = Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
export const luminance = (data: ArrayLike<number>, i: number) => 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]]

/** `normals` is the picture of the surfaces: red to the right, green up, blue to the camera. */
export function fitLight(photo: Pixels, normals: Pixels, face: FaceBox): LightFit | null {
  const { width, height } = photo
  const cx = ((face.left + face.right) / 2) * width, cy = ((face.top + face.bottom) / 2) * height
  const rx = ((face.right - face.left) / 2) * width, ry = ((face.bottom - face.top) / 2) * height
  const points: { n: number[]; y: number }[] = []
  for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(height, cy + ry); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(width, cx + rx); x++) {
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue
    const i = (y * width + x) * 4
    const n = [normals.data[i] / 127.5 - 1, normals.data[i + 1] / 127.5 - 1, normals.data[i + 2] / 127.5 - 1]
    const size = Math.hypot(...n)
    if (size < 0.5) continue
    points.push({ n: n.map((v) => v / size), y: luminance(photo.data, i) })
  }
  if (points.length < 200) return null
  const step = Math.max(1, Math.floor(points.length / 2500))
  const some = points.filter((_, i) => i % step === 0)
  const middle = some.reduce((sum, p) => sum + p.y, 0) / some.length
  const spread = some.reduce((sum, p) => sum + Math.abs(p.y - middle), 0) / some.length || 1e-6

  let best = { error: Infinity, side: 0, height: 0, base: middle, gain: 0 }
  const look = (side: number, up: number) => {
    const [a, h] = [(side * Math.PI) / 180, (up * Math.PI) / 180]
    const l = [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)]
    const lit = some.map(({ n }) => Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]))
    let weights = some.map(() => 1), base = middle, gain = 0
    // Eyes, brows and hair have another color; they count less each time.
    for (let round = 0; round < 5; round++) {
      let w = 0, wx = 0, wy = 0, wxx = 0, wxy = 0
      some.forEach(({ y }, i) => { const k = weights[i], x = lit[i]; w += k; wx += k * x; wy += k * y; wxx += k * x * x; wxy += k * x * y })
      const wide = w * wxx - wx * wx
      gain = wide > 1e-9 ? Math.max(0, (w * wxy - wx * wy) / wide) : 0
      base = (wy - gain * wx) / w
      if (base < 0) { base = 0; gain = wxx ? wxy / wxx : 0 }
      weights = some.map(({ y }, i) => 1 / (1 + ((y - base - gain * lit[i]) / spread) ** 2))
    }
    const error = some.reduce((sum, { y }, i) => sum + Math.log1p(((y - base - gain * lit[i]) / spread) ** 2), 0)
    if (error < best.error) best = { error, side, height: up, base, gain }
  }
  for (let side = -165; side <= 180; side += 15) for (let up = -45; up <= 75; up += 15) look(side, up)
  const { side, height: up } = best
  for (const a of [-10, -5, 0, 5, 10]) for (const h of [-10, -5, 0, 5, 10]) look(side + a, up + h)
  const flat = some.reduce((sum, { y }) => sum + Math.log1p(((y - middle) / spread) ** 2), 0)
  return {
    side: ((best.side + 540) % 360) - 180,
    height: best.height,
    stops: Math.min(6, Math.log2((best.base + best.gain) / Math.max(best.base, 1e-4))),
    fit: 1 - best.error / flat,
  }
}
