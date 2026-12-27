// The person in the light set: one smooth clay body, 1.70 m tall, looking at the camera.
// Its shape is a distance function (how far a point is from the clay), so parts melt into each other. A mesh is cut from it once.
import type { Vec } from '@/lib/lightScene'

export interface Lamp { at: Vec; power: number; soft: boolean }

/** Joins two shapes; `k` is how far (m) the clay is smeared over the seam. */
const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const carve = (a: number, b: number, k: number) => -melt(-a, b, k)
function egg(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  // Math.hypot is many times slower, and this runs millions of times.
  const u = x / rx, v = y / ry, w = z / rz, a = Math.sqrt(u * u + v * v + w * w), b = Math.sqrt((u / rx) ** 2 + (v / ry) ** 2 + (w / rz) ** 2)
  return b < 1e-6 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b
}
/** From one ball to another, given as x, y, z, radius. */
function limb(x: number, y: number, z: number, ax: number, ay: number, az: number, ar: number, bx: number, by: number, bz: number, br: number): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az
  const n = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)))
  return Math.sqrt((px - dx * n) ** 2 + (py - dy * n) ** 2 + (pz - dz * n) ** 2) - (ar + (br - ar) * n)
}

/** Torso: height, half the width, half the depth, how far it sits to the front. */
const TORSO = [
  [0.74, 0.1, 0.075, -0.012], [0.8, 0.148, 0.1, -0.012], [0.87, 0.167, 0.112, -0.012], [0.95, 0.157, 0.102, -0.006], [1.03, 0.133, 0.087, 0.002], [1.1, 0.124, 0.083, 0.004],
  [1.18, 0.134, 0.093, 0.004], [1.27, 0.143, 0.1, 0.002], [1.34, 0.144, 0.093, -0.006], [1.39, 0.12, 0.078, -0.012], [1.43, 0.078, 0.06, -0.014], [1.47, 0.05, 0.05, -0.012],
]
const STEPS = 146, FROM = TORSO[0][0], LENGTH = TORSO.at(-1)![0] - FROM
const profile = Array.from({ length: STEPS + 1 }, (_, s) => {
  const y = FROM + (s / STEPS) * LENGTH, i = Math.min(TORSO.length - 2, TORSO.findLastIndex((row) => row[0] <= y + 1e-9))
  const [p0, p1, p2, p3] = [TORSO[Math.max(0, i - 1)], TORSO[i], TORSO[i + 1], TORSO[Math.min(TORSO.length - 1, i + 2)]], n = (y - p1[0]) / (p2[0] - p1[0])
  return [1, 2, 3].map((c) => p1[c] + 0.5 * n * (p2[c] - p0[c] + n * (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c] + n * (3 * (p1[c] - p2[c]) + p3[c] - p0[c]))))
})
function torso(x: number, y: number, z: number): number {
  const s = Math.min(STEPS - 1e-6, Math.max(0, ((y - FROM) / LENGTH) * STEPS)), i = Math.floor(s), n = s - i, a = profile[i], b = profile[i + 1]
  const rx = a[0] + (b[0] - a[0]) * n, rz = a[1] + (b[1] - a[1]) * n, dz = z - a[2] - (b[2] - a[2]) * n
  const u = x / rx, w = dz / rz, p = Math.sqrt(u * u + w * w), q = Math.sqrt((u / rx) ** 2 + (w / rz) ** 2), d = q < 1e-6 ? -Math.min(rx, rz) : (p * (p - 1)) / q
  const over = Math.max(FROM - y, y - FROM - LENGTH)
  return over > 0 ? Math.sqrt(Math.max(d, 0) ** 2 + over * over) : d
}

function head(x: number, y: number, z: number): number {
  let d = melt(egg(x, y - 1.615, z + 0.012, 0.073, 0.085, 0.093), egg(x, y - 1.553, z - 0.019, 0.057, 0.08, 0.066), 0.055)
  d = melt(d, egg(x, y - 1.495, z - 0.057, 0.022, 0.018, 0.019), 0.045) // chin
  d = melt(d, limb(x, y, z, 0, 1.609, 0.079, 0.009, 0.044, 1.609, 0.061, 0.009), 0.03) // brow
  d = carve(d, egg(x - 0.031, y - 1.587, z - 0.1, 0.02, 0.012, 0.018), 0.024) // eye socket
  d = melt(d, egg(x - 0.03, y - 1.586, z - 0.07, 0.014, 0.01, 0.012), 0.006)
  d = melt(d, egg(x - 0.037, y - 1.556, z - 0.045, 0.021, 0.02, 0.022), 0.045) // cheek
  d = melt(d, limb(x, y, z, 0, 1.6, 0.084, 0.007, 0, 1.561, 0.101, 0.0095), 0.018) // nose
  d = melt(d, egg(x - 0.009, y - 1.556, z - 0.094, 0.008, 0.007, 0.009), 0.008)
  d = melt(d, egg(x, y - 1.5295, z - 0.0795, 0.018, 0.0052, 0.0095), 0.008) // lips
  d = melt(d, egg(x, y - 1.5185, z - 0.0785, 0.0155, 0.0062, 0.0095), 0.0075)
  return melt(d, egg(x - 0.074 - (1.58 - y) * -0.12, y - 1.58, z + 0.008, 0.009, 0.031, 0.018), 0.01) // ear
}
function arm(x: number, y: number, z: number): number {
  let d = limb(x, y, z, 0.158, 1.366, -0.008, 0.043, 0.206, 1.09, -0.022, 0.029)
  d = melt(d, egg(x - 0.184, y - 1.23, z + 0.006, 0.033, 0.09, 0.037), 0.035)
  d = melt(d, limb(x, y, z, 0.206, 1.09, -0.022, 0.029, 0.235, 0.85, 0.04, 0.0195), 0.012)
  return melt(d, egg(x - 0.213, y - 1.02, z + 0.004, 0.031, 0.075, 0.031), 0.03)
}
const TIPS = [0.672, 0.66, 0.665, 0.69]
function hand(side: number, y: number, z: number): number {
  const x = side + 0.012
  // The back of the hand looks outwards, the fingers bend a little to the leg.
  const wide = (z - 0.056) + (y - 0.79) * 0.22
  let d = egg(x - 0.25, y - 0.796, wide, 0.0175, 0.056, 0.038)
  for (let f = 0; f < 4; f++) {
    const at = 0.09 - f * 0.018, tip = TIPS[f]
    const finger = melt(limb(x, y, z, 0.25, 0.765, at, 0.0092, 0.247, 0.722, at + 0.009, 0.0085), limb(x, y, z, 0.247, 0.722, at + 0.009, 0.0085, 0.234, tip, at + 0.016, 0.007), 0.004)
    d = melt(d, finger, 0.009)
  }
  const thumb = melt(limb(x, y, z, 0.246, 0.825, 0.068, 0.014, 0.236, 0.775, 0.103, 0.0105), limb(x, y, z, 0.236, 0.775, 0.103, 0.0105, 0.23, 0.738, 0.112, 0.008), 0.006)
  return melt(d, thumb, 0.018)
}
function leg(x: number, y: number, z: number): number {
  let d = limb(x, y, z, 0.086, 0.83, -0.006, 0.083, 0.092, 0.47, 0.002, 0.05)
  d = melt(d, egg(x - 0.092, y - 0.68, z - 0.018, 0.066, 0.17, 0.064), 0.05)
  d = melt(d, limb(x, y, z, 0.092, 0.47, 0, 0.048, 0.1, 0.09, -0.022, 0.029), 0.02)
  d = melt(d, egg(x - 0.097, y - 0.345, z + 0.026, 0.048, 0.105, 0.046), 0.04) // calf
  d = melt(d, egg(x - 0.092, y - 0.468, z - 0.02, 0.024, 0.06, 0.024), 0.06) // knee
  d = melt(d, egg(x - 0.1, y - 0.034, z + 0.034, 0.03, 0.036, 0.034), 0.05) // heel
  d = melt(d, limb(x, y, z, 0.102, 0.066, 0.005, 0.034, 0.114, 0.026, 0.115, 0.024), 0.035)
  d = melt(d, egg(x - 0.116, y - 0.02, z - 0.128, 0.043, 0.024, 0.05), 0.03)
  return Math.max(d, 0.002 - y)
}

/** How far a point is from the clay; negative inside. Both halves are the same. */
export function clay(side: number, y: number, z: number): number {
  const x = Math.abs(side)
  let d = 0.2
  // Parts too far away to matter are left out, for speed.
  if (y > 0.6 && y < 1.62 && x < 0.26) {
    d = torso(x, y, z)
    d = melt(d, egg(x, y - 0.875, z + 0.05, 0.135, 0.085, 0.07), 0.06)
    d = melt(d, egg(x, y - 1.275, z - 0.052, 0.108, 0.075, 0.048), 0.07)
    d = melt(d, limb(x, y, z, 0, 1.455, -0.026, 0.032, 0.146, 1.384, -0.014, 0.031), 0.05) // from the neck to the shoulder
    d = melt(d, limb(x, y, z, 0.018, 1.402, 0.047, 0.007, 0.132, 1.405, 0.012, 0.007), 0.02) // collarbone
  }
  if (y < 1.02) { const low = leg(x, y, z); d = y > 0.6 ? melt(d, low, 0.055) : low }
  if (y > 1.32) d = melt(melt(d, limb(x, y, z, 0, 1.4, -0.018, 0.049, 0, 1.535, 0, 0.046), 0.035), head(x, y, z), 0.022)
  if (y > 0.55 && y < 1.55 && x > 0.06) d = melt(d, y < 0.95 ? melt(arm(x, y, z), hand(x, y, z), 0.02) : arm(x, y, z), y > 1.2 ? 0.03 : 0.006)
  return d
}

type Box = [Vec, Vec]
interface Grid { from: Vec; step: number; size: Vec; far: Float32Array }
function sample([from, to]: Box, step: number): Grid {
  const size = from.map((v, i) => Math.ceil((to[i] - v) / step) + 1) as Vec, [w, h, d] = size, far = new Float32Array(w * h * d), B = 5
  for (let k = 0; k < d; k += B) for (let j = 0; j < h; j += B) for (let i = 0; i < w; i += B) {
    // Far from the clay one value does for the whole block.
    const rough = clay(from[0] + (i + 2) * step, from[1] + (j + 2) * step, from[2] + (k + 2) * step), skip = Math.abs(rough) > step * 4.4 + 0.012
    for (let c = k; c < Math.min(d, k + B); c++) for (let b = j; b < Math.min(h, j + B); b++) for (let a = i; a < Math.min(w, i + B); a++)
      far[(c * h + b) * w + a] = skip ? rough : clay(from[0] + a * step, from[1] + b * step, from[2] + c * step)
  }
  return { from, step, size, far }
}
function look({ from, step, size: [w, h, d], far }: Grid, x: number, y: number, z: number): number | undefined {
  const u = (x - from[0]) / step, v = (y - from[1]) / step, t = (z - from[2]) / step
  if (u < 0 || v < 0 || t < 0 || u >= w - 1 || v >= h - 1 || t >= d - 1) return undefined
  const i = u | 0, j = v | 0, k = t | 0, a = u - i, b = v - j, c = t - k, at = (k * h + j) * w + i, up = w * h
  // Written out, as this runs for every step of every ray.
  const r0 = far[at] + (far[at + 1] - far[at]) * a, r1 = far[at + w] + (far[at + w + 1] - far[at + w]) * a
  const n = at + up, r2 = far[n] + (far[n + 1] - far[n]) * a, r3 = far[n + w] + (far[n + w + 1] - far[n + w]) * a
  const near = r0 + (r1 - r0) * b
  return near + (r2 + (r3 - r2) * b - near) * c
}

interface Mesh { points: number[]; faces: number[] }
/** One point per cell that the surface passes, one square per crossed edge. */
function cut({ from, step, size: [w, h, d], far }: Grid, mesh: Mesh) {
  const index = new Int32Array(w * h * d).fill(-1), move = [1, w, w * h]
  for (let k = 0; k < d - 1; k++) for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const at = (k * h + j) * w + i
    // The surface is further away than this cell reaches.
    if (Math.abs(far[at]) > step * 3) continue
    let x = 0, y = 0, z = 0, count = 0
    for (let axis = 0; axis < 3; axis++) for (let n = 0; n < 4; n++) {
      const s = n & 1, t = n >> 1, o1 = (axis + 1) % 3, o2 = (axis + 2) % 3
      const start = at + s * move[o1] + t * move[o2], a = far[start], b = far[start + move[axis]]
      if (a < 0 === b < 0) continue
      const p = [0, 0, 0]
      p[axis] = a / (a - b); p[o1] = s; p[o2] = t
      x += p[0]; y += p[1]; z += p[2]; count++
    }
    if (!count) continue
    index[at] = mesh.points.length / 3
    mesh.points.push(from[0] + (i + x / count) * step, from[1] + (j + y / count) * step, from[2] + (k + z / count) * step)
  }
  for (let k = 1; k < d - 1; k++) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const at = (k * h + j) * w + i, inside = far[at] < 0
    if (index[at] < 0) continue
    for (let axis = 0; axis < 3; axis++) {
      if (inside === far[at + move[axis]] < 0) continue
      const [m1, m2] = [move[(axis + 1) % 3], move[(axis + 2) % 3]]
      const [a, b, c, e] = [index[at - m1 - m2], index[at - m2], index[at], index[at - m1]]
      if (Math.min(a, b, c, e) < 0) continue
      mesh.faces.push(...(inside ? [a, b, c, a, c, e] : [a, e, c, a, c, b]))
    }
  }
}

interface Figure { points: Float32Array; out: Float32Array; faces: Uint32Array; /** How open each point is to the light around it. */ open: Float32Array; grids: Grid[] }
const HEAD: Box = [[-0.12, 1.462, -0.13], [0.12, 1.72, 0.135]], HAND: Box = [[0.19, 0.635, -0.01], [0.278, 0.87, 0.14]]
const LEFT: Box = [[-HAND[1][0], HAND[0][1], HAND[0][2]], [-HAND[0][0], HAND[1][1], HAND[1][2]]]
const BODY: Box = [[-0.32, -0.02, -0.18], [0.32, 1.735, 0.22]]
const within = ([a, b]: Box, x: number, y: number, z: number, edge: number) => x > a[0] + edge && y > a[1] + edge && z > a[2] + edge && x < b[0] - edge && y < b[1] - edge && z < b[2] - edge

function build(): Figure {
  const fine = [sample(HEAD, 0.0042), sample(HAND, 0.0042), sample(LEFT, 0.0042)], coarse = sample(BODY, 0.01)
  const mesh: Mesh = { points: [], faces: [] }
  cut(coarse, mesh)
  // Face and hands get their own finer mesh.
  const { points } = mesh, inFine = (n: number) => [HEAD, HAND, LEFT].some((box) => within(box, points[n * 3], points[n * 3 + 1], points[n * 3 + 2], 0.012))
  const kept: number[] = []
  for (let f = 0; f < mesh.faces.length; f += 3) if (![0, 1, 2].every((n) => inFine(mesh.faces[f + n]))) kept.push(mesh.faces[f], mesh.faces[f + 1], mesh.faces[f + 2])
  mesh.faces = kept
  for (const grid of fine) cut(grid, mesh)

  const count = points.length / 3, out = new Float32Array(points.length), open = new Float32Array(count), e = 0.0012
  const near = (x: number, y: number, z: number) => look(fine[0], x, y, z) ?? look(coarse, x, y, z) ?? 1
  for (let n = 0; n < count; n++) {
    let x = points[n * 3], y = points[n * 3 + 1], z = points[n * 3 + 2], nx = 0, ny = 1, nz = 0
    for (let pass = 0; pass < 2; pass++) {
      // Four corners of a tetrahedron give the slope in all three directions.
      const a = clay(x + e, y - e, z - e), b = clay(x - e, y - e, z + e), c = clay(x - e, y + e, z - e), g = clay(x + e, y + e, z + e)
      nx = a - b - c + g; ny = c + g - a - b; nz = b + g - a - c
      const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      nx /= size; ny /= size; nz /= size
      if (pass) break
      const off = Math.max(-0.003, Math.min(0.003, (a + b + c + g) / 4))
      x -= nx * off; y -= ny * off; z -= nz * off
    }
    points[n * 3] = x; points[n * 3 + 1] = y; points[n * 3 + 2] = z
    out[n * 3] = nx; out[n * 3 + 1] = ny; out[n * 3 + 2] = nz
    let hidden = 0
    for (const far of [0.008, 0.02, 0.045, 0.09]) hidden += Math.max(0, far - Math.max(0, near(x + nx * far, y + ny * far, z + nz * far))) / far
    open[n] = Math.max(0.25, 1 - hidden * 0.22)
  }
  return { points: new Float32Array(points), out, faces: new Uint32Array(mesh.faces), open, grids: [fine[0], coarse] }
}
let built: Figure | undefined
export const figure = () => (built ??= build())

let rough: Vec[][] | undefined
/** The same body with few faces, for its shadow on the floor. */
export function roughFigure(): Vec[][] {
  if (rough) return rough
  const { points, faces }: Mesh = { points: [], faces: [] }, mesh = { points, faces }
  cut(sample([[-0.36, -0.06, -0.24], [0.36, 1.78, 0.28]], 0.034), mesh)
  const at = (n: number): Vec => [points[n * 3], points[n * 3 + 1], points[n * 3 + 2]]
  return (rough = Array.from({ length: faces.length / 6 }, (_, f) => [at(faces[f * 6]), at(faces[f * 6 + 1]), at(faces[f * 6 + 2]), at(faces[f * 6 + 5])]))
}

/** 1 when nothing of the body is between the point and the lamp, with a soft edge for large lamps. */
function reach(grids: Grid[], x: number, y: number, z: number, dx: number, dy: number, dz: number, soft: boolean): number {
  let clear = 1
  for (let t = 0.004; t < 0.9;) {
    const a = x + dx * t, b = y + dy * t, c = z + dz * t
    const far = look(grids[0], a, b, c) ?? look(grids[1], a, b, c)
    if (far === undefined) break
    clear = Math.min(clear, ((soft ? 5 : 12) * (far + 0.001)) / t)
    if (clear <= 0.01) return 0
    t += Math.min(0.05, Math.max(0.004, far * 0.9))
  }
  return clear * clear * (3 - 2 * clear)
}
const known = new Map<string, Float32Array>()
/** How bright every point of the body is under these lamps. */
export function lit(lamps: Lamp[]): Float32Array {
  const key = JSON.stringify(lamps), before = known.get(key)
  if (before) return before
  const { points, out, open, grids, faces } = figure(), count = open.length, light = open.map((n) => n * 0.1)
  for (const { at, power, soft } of lamps) {
    const facing = new Float32Array(count), wrap = soft ? 0.25 : 0.03
    let clear = new Float32Array(count)
    for (let n = 0; n < count; n++) {
      const x = points[n * 3], y = points[n * 3 + 1], z = points[n * 3 + 2], nx = out[n * 3], ny = out[n * 3 + 1], nz = out[n * 3 + 2]
      let dx = at[0] - x, dy = at[1] - y, dz = at[2] - z
      const size = Math.sqrt(dx * dx + dy * dy + dz * dz)
      dx /= size; dy /= size; dz /= size
      const turn = nx * dx + ny * dy + nz * dz
      if (turn <= -wrap) continue
      // Where the surface turns away, the edge of the lamp still reaches it.
      const bend = Math.max(0, wrap + 0.1 - turn)
      dx += nx * bend; dy += ny * bend; dz += nz * bend
      const long = Math.sqrt(dx * dx + dy * dy + dz * dz)
      facing[n] = (turn + wrap) / (1 + wrap)
      clear[n] = reach(grids, x + nx * 0.007, y + ny * 0.007, z + nz * 0.007, dx / long, dy / long, dz / long, soft)
    }
    // The rays are a little noisy at the edge of a shadow: each point takes the average with its neighbors.
    for (let pass = 0; pass < (soft ? 4 : 2); pass++) {
      const sum = clear.slice(), many = new Float32Array(count).fill(1)
      for (let f = 0; f < faces.length; f += 3) {
        const a = faces[f], b = faces[f + 1], c = faces[f + 2], all = clear[a] + clear[b] + clear[c]
        sum[a] += all; sum[b] += all; sum[c] += all
        many[a] += 3; many[b] += 3; many[c] += 3
      }
      clear = sum.map((n, i) => n / many[i])
    }
    for (let n = 0; n < count; n++) light[n] += power * facing[n] * clear[n] * (0.55 + 0.45 * open[n])
  }
  if (known.size > 5) known.delete(known.keys().next().value!)
  known.set(key, light)
  return light
}

const CLAY: Vec = [222, 190, 166], SHADES = 1024, BRIGHTEST = 2
/** Bright parts fade out softly to white, dark ones get a little warmer. */
const shades = new Uint32Array(SHADES + 1)
for (let i = 0; i <= SHADES; i++) {
  const v = (i / SHADES) * BRIGHTEST, by = v < 0.6 ? v : 0.6 + 0.42 * (1 - Math.exp(-(v - 0.6) / 0.42)), dark = Math.max(0, 0.5 - by), white = Math.min(0.75, Math.max(0, v - 0.95) * 0.9)
  const [r, g, b] = [CLAY[0] * by * (1 + dark * 0.12), CLAY[1] * by, CLAY[2] * by * (1 - dark * 0.12)].map((c) => Math.min(255, Math.round(c + (252 - c) * white)))
  shades[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
}

export interface View { at: Vec; right: Vec; up: Vec; front: Vec; scale: number; width: number; height: number }
export interface Picture { x: number; y: number; width: number; height: number; pixels: Uint32Array<ArrayBuffer> }
/** `fill` is a weak light from the viewer, so the shape stays readable from behind. Draws the body with `sharp` pixels per point of the canvas; x and y are where the picture belongs, in those pixels. */
export function drawFigure(view: View, lamps: Lamp[], sharp: number, fill = 0): Picture | null {
  const { points, out, faces, open } = figure(), base = lit(lamps), light = fill ? new Float32Array(base) : base, count = light.length, { at, right, up, front } = view, scale = view.scale * sharp
  const sx = new Float32Array(count), sy = new Float32Array(count), near = new Float32Array(count)
  let [left, top, end, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let n = 0; n < count; n++) {
    const [x, y, z] = [points[n * 3] - at[0], points[n * 3 + 1] - at[1], points[n * 3 + 2] - at[2]]
    const far = x * front[0] + y * front[1] + z * front[2]
    if (far < 0.05) return null
    if (fill) light[n] += Math.max(0, -(x * out[n * 3] + y * out[n * 3 + 1] + z * out[n * 3 + 2]) / Math.sqrt(x * x + y * y + z * z)) * fill * open[n]
    const by = scale / far
    const px = (view.width * sharp) / 2 + (x * right[0] + y * right[1] + z * right[2]) * by, py = (view.height * sharp) / 2 - (x * up[0] + y * up[1] + z * up[2]) * by
    sx[n] = px; sy[n] = py; near[n] = 1 / far
    if (px < left) left = px
    if (px > end) end = px
    if (py < top) top = py
    if (py > bottom) bottom = py
  }
  left = Math.max(0, Math.floor(left)); top = Math.max(0, Math.floor(top)); end = Math.min(Math.round(view.width * sharp), Math.ceil(end)); bottom = Math.min(Math.round(view.height * sharp), Math.ceil(bottom))
  const width = end - left, height = bottom - top
  if (width < 1 || height < 1) return null
  const pixels = new Uint32Array(width * height), depth = new Float32Array(width * height), shade = SHADES / BRIGHTEST
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f], b = faces[f + 1], c = faces[f + 2]
    const ax = sx[a] - left, ay = sy[a] - top, bx = sx[b] - left, by = sy[b] - top, cx = sx[c] - left, cy = sy[c] - top
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    // Turned away.
    if (area >= 0) continue
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    if (x1 < x0 || y1 < y0) continue
    const u1 = (cy - ay) / area, u2 = -(cx - ax) / area, v1 = -(by - ay) / area, v2 = (bx - ax) / area
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - ay
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - ax, u = dx * u1 + dy * u2, v = dx * v1 + dy * v2
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue
        const close = near[a] + (near[b] - near[a]) * u + (near[c] - near[a]) * v, i = y * width + x
        if (close <= depth[i]) continue
        depth[i] = close
        pixels[i] = shades[Math.min(SHADES, Math.max(0, ((light[a] + (light[b] - light[a]) * u + (light[c] - light[a]) * v) * shade) | 0))]
      }
    }
  }
  return { x: left, y: top, width, height, pixels }
}
