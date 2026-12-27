// The light set as flat colored faces: a person, lamps on stands, boards, the camera and the wall.
import type { GearKind, Stage, StageItem, Vec } from '@/lib/lightScene'

export type Color = [number, number, number]
export interface Face {
  points: Vec[]
  color: Color
  /** Away from the inside of its shape; a flat sheet is seen from both sides and has none. */
  out?: Vec
  /** Shines itself, so light and shadow do not change it. */
  glow?: boolean
  alpha?: number
  id?: string
  person?: boolean
}

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a: Vec, n: number): Vec => [a[0] * n, a[1] * n, a[2] * n]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: Vec): Vec => times(a, 1 / (Math.hypot(...a) || 1))
export const middle = (points: Vec[]) => times(points.reduce(add), 1 / points.length)

interface Axes { right: Vec; up: Vec; front: Vec }
/** `front` points at the aim, `right` stays level. */
export function axes(front: Vec): Axes {
  const f = unit(front)
  const right = Math.abs(f[1]) > 0.999 ? ([1, 0, 0] as Vec) : unit(cross([0, 1, 0], f))
  return { right, up: cross(f, right), front: f }
}
const put = (center: Vec, { right, up, front }: Axes, x: number, y: number, z = 0) => add(center, add(times(right, x), add(times(up, y), times(front, z))))

type Look = Omit<Face, 'points' | 'color' | 'out'>
/** Joins outlines with the same number of points to a closed shape. */
function skin(rings: Vec[][], color: Color, look: Look = {}): Face[] {
  const center = middle(rings.flat())
  const faces: Vec[][] = [rings[0], rings.at(-1)!]
  for (let r = 1; r < rings.length; r++) rings[r].forEach((point, i) => {
    const next = (i + 1) % rings[r].length
    faces.push([rings[r - 1][i], point, rings[r][next], rings[r - 1][next]])
  })
  // Out of the axis of the shape, not of its middle: long tubes would light up wrongly near their ends.
  const [from, to] = [middle(rings[0]), middle(rings.at(-1)!)], along = unit(sub(to, from))
  return faces.map((points, i) => {
    const m = middle(points), side = sub(m, center)
    return { points, color, out: i === 0 ? times(along, -1) : i === 1 ? along : unit(sub(side, times(along, dot(side, along)))), ...look }
  })
}
const ring = (center: Vec, a: Axes, rx: number, ry = rx, sides = 10, turn = 0) => Array.from({ length: sides }, (_, i) => put(center, a, Math.cos((i + turn) / sides * 2 * Math.PI) * rx, Math.sin((i + turn) / sides * 2 * Math.PI) * ry))
function tube(from: Vec, to: Vec, r1: number, r2: number, color: Color, look?: Look, sides = 8): Face[] {
  const a = axes(sub(to, from))
  return skin([ring(from, a, r1, r1, sides), ring(to, a, r2, r2, sides)], color, look)
}
function ball(center: Vec, radius: Vec, color: Color, look: Look = {}, sides = 12, steps = 7): Face[] {
  const at = (i: number, j: number): Vec => {
    const [a, b] = [(i / sides) * 2 * Math.PI, (j / steps) * Math.PI]
    return add(center, [Math.sin(b) * Math.cos(a) * radius[0], Math.cos(b) * radius[1], Math.sin(b) * Math.sin(a) * radius[2]])
  }
  return Array.from({ length: sides * steps }, (_, k) => {
    const [i, j] = [k % sides, Math.floor(k / sides)]
    const points = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
    const m = sub(middle(points), center)
    return { points, color, out: unit([m[0] / radius[0], m[1] / radius[1], m[2] / radius[2]]), ...look }
  })
}
const box = (center: Vec, a: Axes, w: number, h: number, d: number, color: Color, look?: Look) =>
  skin([-d / 2, d / 2].map((z) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => put(center, a, x, y, z))), color, look)
const sheet = (center: Vec, a: Axes, w: number, h: number, color: Color, look?: Look): Face => ({ points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => put(center, a, x, y)), color, ...look })

const METAL: Color = [96, 99, 108], BLACK: Color = [44, 45, 51], SKIN: Color = [214, 206, 198], CLOTH: Color = [176, 180, 190]
const UPRIGHT = axes([0, 1, 0])

/** Height, half the width and half the depth of the body from the hips to the neck. */
const BODY: Vec[] = [[0.8, 0.15, 0.1], [0.87, 0.17, 0.115], [0.95, 0.166, 0.112], [1.06, 0.132, 0.092], [1.16, 0.14, 0.1], [1.27, 0.16, 0.112], [1.35, 0.17, 0.1], [1.4, 0.15, 0.08], [1.44, 0.095, 0.062], [1.47, 0.052, 0.05]]
const smooth = (rows: Vec[], steps: number): Vec[] => rows.slice(1).flatMap((to, i) => {
  const from = rows[i], before = rows[Math.max(0, i - 1)], after = rows[Math.min(rows.length - 1, i + 2)]
  return Array.from({ length: steps }, (_, k) => {
    const n = (k + 1) / steps
    return from.map((p1, c) => { const [p0, p2, p3] = [before[c], to[c], after[c]]; return p1 + 0.5 * n * (p2 - p0 + n * (2 * p0 - 5 * p1 + 4 * p2 - p3 + n * (3 * (p1 - p2) + p3 - p0))) }) as Vec
  })
})

function build(): Face[] {
  const look = { person: true }
  const rows = [BODY[0], ...smooth(BODY, 3)]
  const body = rows.slice(1).flatMap(([y, x, z], i) => skin([ring([0, rows[i][0], 0], UPRIGHT, rows[i][1], rows[i][2], 32), ring([0, y, 0], UPRIGHT, x, z, 32)], CLOTH, look))
  const limb = (from: Vec, to: Vec, r1: number, r2: number, color: Color) => [...tube(from, to, r1, r2, color, look, 14), ...ball(to, [r2, r2, r2], color, look, 12, 8)]
  const sides = [-1, 1].flatMap((s) => [
    ...limb([0.085 * s, 0.86, 0], [0.095 * s, 0.47, 0.01], 0.082, 0.055, CLOTH), ...limb([0.095 * s, 0.47, 0.01], [0.1 * s, 0.07, -0.01], 0.055, 0.038, CLOTH),
    ...ball([0.1 * s, 0.04, 0.05], [0.045, 0.04, 0.12], BLACK, look, 10, 6),
    ...tube([0.05 * s, 1.425, 0], [0.172 * s, 1.362, 0], 0.045, 0.055, CLOTH, look, 14),
    ...ball([0.172 * s, 1.36, 0], [0.056, 0.056, 0.056], CLOTH, look, 14, 10),
    ...limb([0.185 * s, 1.35, 0], [0.225 * s, 1.1, -0.01], 0.05, 0.039, CLOTH), ...limb([0.225 * s, 1.1, -0.01], [0.23 * s, 0.86, 0.05], 0.037, 0.026, SKIN),
    ...ball([0.23 * s, 0.8, 0.06], [0.027, 0.065, 0.034], SKIN, look, 10, 6),
  ])
  const nose = ball([0, 1.575, 0.1], [0.012, 0.024, 0.018], SKIN, look, 8, 6)
  return [...body, ...sides, ...tube([0, 1.42, 0], [0, 1.53, 0.01], 0.052, 0.048, SKIN, look, 16), ...ball([0, 1.59, 0.01], [0.077, 0.11, 0.092], SKIN, look, 26, 20), ...nose]
}
let built: Face[] | undefined
/** 1.70 m tall, looking at the camera. */
export const person = () => (built ??= build())

function stand(top: Vec, id: string, base: Vec = [top[0], 0, top[2]]): Face[] {
  const look = { id }, foot = 0.42
  const legs = [90, 210, 330].flatMap((deg) => {
    const a = (deg * Math.PI) / 180
    return tube([base[0], Math.min(0.45, top[1] * 0.6), base[2]], [base[0] + Math.cos(a) * foot, 0.01, base[2] + Math.sin(a) * foot], 0.012, 0.012, METAL, look, 5)
  })
  return [...tube([base[0], 0.12, base[2]], [base[0], top[1], base[2]], 0.017, 0.012, METAL, look, 6), ...legs]
}

export const WARM: Color = [255, 236, 196], SKY: Color = [205, 228, 255], SUN: Color = [255, 208, 92]
/** Half the size of what shines, for the beam. */
export const SPREAD: Record<GearKind, number> = { softbox: 0.42, window: 0.55, head: 0.09, sun: 0.15, flash: 0.06, ring: 0.2, reflector: 0.38, flag: 0, camera: 0 }

function panes(center: Vec, a: Axes, w: number, h: number, look: Look): Face[] {
  const bars = [-1, 0, 1].map((n) => box(put(center, a, (n * w) / 2, 0), a, 0.05, h + 0.05, 0.05, [232, 232, 235], look))
  const cross = [-1, 0, 1].map((n) => box(put(center, a, 0, (n * h) / 2), a, w, 0.05, 0.05, [232, 232, 235], look))
  return [sheet(center, a, w, h, SKY, { ...look, glow: true, alpha: 0.85 }), ...[...bars, ...cross].flat()]
}

function gear(item: StageItem, wall: number): Face[] {
  const { id, kind, at, aim } = item
  const a = axes(sub(aim, at)), look = { id }, glow = { id, glow: true }
  const back = (z: number) => put(at, a, 0, 0, -z)
  const level = axes([aim[0] - at[0], 0, aim[2] - at[2]])
  switch (kind) {
    case 'softbox': {
      const corners = (z: number, r: number) => ring(put(at, a, 0, 0, z), a, r * Math.SQRT2, r * Math.SQRT2, 4, 0.5)
      const lamp = [...skin([corners(-0.38, 0.08), corners(0, 0.45)], BLACK, look), { ...sheet(put(at, a, 0, 0, 0.01), a, 0.86, 0.86, WARM, glow), out: a.front }, ...box(back(0.48), a, 0.12, 0.14, 0.22, METAL, look)]
      if (!item.boom) return [...lamp, ...stand(back(0.48), id)]
      const hold = back(0.45), pole: Vec = [1.25, hold[1] - 0.12, hold[2]]
      const end = add(pole, times(unit(sub(pole, hold)), 0.55))
      return [...lamp, ...stand(pole, id), ...tube(hold, end, 0.014, 0.014, METAL, look, 6), ...box(add(end, [0, -0.1, 0]), UPRIGHT, 0.14, 0.1, 0.18, [150, 92, 60], look)]
    }
    case 'head': return [...tube(back(0.32), back(0.1), 0.07, 0.07, BLACK, look, 10), ...tube(back(0.1), at, 0.07, 0.115, METAL, look, 10), { points: ring(put(at, a, 0, 0, 0.005), a, 0.105, 0.105, 12), color: WARM, out: a.front, ...glow }, ...stand(back(0.24), id)]
    case 'window': {
      const top = at[1] + 0.35
      return panes([at[0], (top + 0.4) / 2, at[2]], level, 1.3, top - 0.4, look)
    }
    case 'sun': {
      // Behind the person the window is in the wall, otherwise it stands where the light comes in.
      const behind = at[2] < -0.5
      const frame = behind
        ? panes([at[0] * 0.9, 1.45, 0.03 - wall], axes([0, 0, 1]), 1.5, 2.1, look)
        : panes([at[0] * 0.6, 1.45, at[2] * 0.6], level, 1.3, 2.1, look)
      return [...ball(at, [0.15, 0.15, 0.15], SUN, glow, 12, 8), ...frame]
    }
    case 'reflector': return [{ points: ring(at, a, 0.4, 0.4, 18), color: [236, 236, 238], ...look }, ...stand(put(at, a, 0, -0.38, -0.03), id)]
    case 'flag': return [sheet(at, level, 0.6, 1, [22, 22, 25], look), ...stand(put(at, level, 0, 0.5, -0.03), id)]
    case 'flash': return box(at, a, 0.09, 0.08, 0.07, WARM, glow)
    case 'ring': {
      const [inner, outer] = [ring(put(at, a, 0, 0, 0.1), a, 0.14, 0.14, 16), ring(put(at, a, 0, 0, 0.1), a, 0.23, 0.23, 16)]
      return inner.map((point, i) => ({ points: [point, inner[(i + 1) % 16], outer[(i + 1) % 16], outer[i]], color: WARM, ...glow }))
    }
    case 'camera': return [...box(at, a, 0.16, 0.11, 0.08, BLACK, look), ...tube(at, put(at, a, 0, 0, 0.17), 0.045, 0.045, METAL, look, 10), ...stand(add(at, [0, -0.07, 0]), id)]
  }
}

export const stageFaces = (stage: Stage): Face[] => [...person(), ...stage.items.flatMap((item) => gear(item, stage.wall))]
