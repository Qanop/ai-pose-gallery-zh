// The mannequin drawings have large heads, above all in sitting poses, and FLUX.2 traces them line by line.
// People then look short. Words do not change that, so the head is made smaller in the drawing itself.

import type { PoseItem } from '@/types/gallery'

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface HeadOval {
  /** Centre, half axes (long, short) and direction of the long axis, in pixels. */
  x: number
  y: number
  long: number
  short: number
  dx: number
  dy: number
}

const LINE = 150
const RAYS = 72

/**
 * Finds the head of a line drawing: the clean oval that borders on the background for a good part of its outline.
 * Candidates come from the outer contour and from closed shapes; each is then checked against the lines.
 * Null when nothing fits well, as in depth maps and photos. `near` is a rough position, for heads between two arms.
 */
export function findHead(pixels: Pixels, near?: { x: number; y: number }): HeadOval | null {
  const { data, width, height } = pixels
  const size = width * height
  const dark = new Uint8Array(size)
  for (let i = 0; i < size; i++) if (data[i * 4] < LINE) dark[i] = 1
  const outside = floodOutside(dark, width, height)
  let figure = 0
  for (let i = 0; i < size; i++) if (!outside[i]) figure++
  if (figure < size * 0.01 || figure > size * 0.9) return null
  const typical = Math.sqrt(figure / Math.PI)

  let best: HeadOval | null = null
  let bestScore = near ? 0 : 4.1
  const check = (oval: HeadOval | null) => {
    if (!oval || (near && Math.hypot(oval.x - near.x, oval.y - near.y) > width * 0.07)) return
    const radius = Math.sqrt(oval.long * oval.short)
    if (oval.long / oval.short > 1.6 || radius < typical * 0.2 || radius > typical * 0.55) return
    let hit = 0, free = 0
    const reach = Math.max(2, Math.round(radius * 0.06))
    for (let ray = 0; ray < RAYS; ray++) {
      const angle = (ray / RAYS) * 2 * Math.PI
      const u = Math.cos(angle) * oval.long, v = Math.sin(angle) * oval.short
      const px = u * oval.dx - v * oval.dy, py = u * oval.dy + v * oval.dx
      const length = Math.hypot(px, py)
      let line = false
      for (let step = -reach; step <= reach && !line; step++) line = dark[at(oval.x + px * (1 + step / length), oval.y + py * (1 + step / length))] === 1
      if (!line) continue
      hit++
      const beyond = 1 + (reach + 4) / length
      if (outside[at(oval.x + px * beyond, oval.y + py * beyond)]) free++
    }
    hit /= RAYS
    free /= RAYS
    if (hit < (near ? 0.55 : 0.68) || (!near && free < 0.25)) return
    let inside = 0, lines = 0, leak = 0
    const r = Math.ceil(oval.long)
    for (let y = -r; y <= r; y += 2) for (let x = -r; x <= r; x += 2) {
      const u = (x * oval.dx + y * oval.dy) / oval.long, v = (y * oval.dx - x * oval.dy) / oval.short
      if (u * u + v * v > 0.7) continue
      const i = at(oval.x + x, oval.y + y)
      inside++
      lines += dark[i]
      leak += outside[i]
    }
    if (leak / inside > (near ? 0.08 : 0.03)) return
    const score = hit * 3 + free * 2 - (lines / inside) * 6 + Math.min(radius / typical, 0.4) * 2 - (oval.y / height) * 0.5
    if (score > bestScore) { best = oval; bestScore = score }
  }
  const at = (x: number, y: number) =>
    Math.min(height - 1, Math.max(0, Math.round(y))) * width + Math.min(width - 1, Math.max(0, Math.round(x)))

  for (const contour of contours(dark, outside, width, height)) {
    const points = contour.length / 2
    const window = Math.min(points, Math.ceil(typical * 1.6))
    for (let start = 0; start < points; start += 4) {
      for (let length = Math.ceil(typical * 0.25); length <= window; length = Math.ceil(length * 1.15)) {
        check(fitOval(contour, start, length))
      }
      if (points < typical * 0.3) break
    }
  }
  return best
}

/** 1 for every pixel of the background around the figure. */
function floodOutside(dark: Uint8Array, width: number, height: number): Uint8Array {
  const outside = new Uint8Array(dark.length)
  const stack: number[] = []
  const add = (i: number) => { if (!dark[i] && !outside[i]) { outside[i] = 1; stack.push(i) } }
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1) }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width
    if (x > 0) add(i - 1)
    if (x < width - 1) add(i + 1)
    if (i >= width) add(i - width)
    if (i < width * (height - 1)) add(i + width)
  }
  return outside
}

/** Borders of all white areas, walked in order: x, y, x, y ... with every second pixel. */
function contours(dark: Uint8Array, outside: Uint8Array, width: number, height: number): Float64Array[] {
  const visited = new Uint8Array(dark.length)
  const result: Float64Array[] = []
  const steps = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
  // The outer contour is walked on the ink, the closed shapes on the white inside.
  const walk = (start: number, inkSide: boolean) => {
    const on = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false
      const i = y * width + x
      return inkSide ? !outside[i] : !dark[i]
    }
    const path: number[] = []
    let x = start % width, y = Math.floor(start / width), dir = 0
    const x0 = x, y0 = y
    for (let n = 0; n < 20000; n++) {
      if (n % 2 === 0) path.push(x, y)
      visited[y * width + x] = 1
      let turned = 0
      dir = (dir + 5) % 8
      while (turned < 8 && !on(x + steps[dir][0], y + steps[dir][1])) { dir = (dir + 1) % 8; turned++ }
      if (turned === 8) break
      x += steps[dir][0]
      y += steps[dir][1]
      if (x === x0 && y === y0) break
    }
    if (path.length > 60) result.push(Float64Array.from(path))
  }
  for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) {
    const i = y * width + x
    if (visited[i]) continue
    if (!outside[i] && outside[i - width] && !visited[i - 1]) walk(i, true)
    else if (!dark[i] && !outside[i] && dark[i - width] && dark[i - 1]) walk(i, false)
  }
  return result
}

/** Least squares ellipse through part of a contour. */
function fitOval(contour: Float64Array, start: number, length: number): HeadOval | null {
  const total = contour.length / 2
  if (length > total) return null
  let mx = 0, my = 0
  for (let n = 0; n < length; n += 2) { const i = ((start + n) % total) * 2; mx += contour[i]; my += contour[i + 1] }
  const used = Math.ceil(length / 2)
  mx /= used
  my /= used
  const m = Array.from({ length: 5 }, () => new Float64Array(6))
  const row = [0, 0, 0, 0, 0, 1]
  for (let n = 0; n < length; n += 2) {
    const i = ((start + n) % total) * 2
    const x = (contour[i] - mx) / 50, y = (contour[i + 1] - my) / 50
    row[0] = x * x; row[1] = x * y; row[2] = y * y; row[3] = x; row[4] = y
    for (let a = 0; a < 5; a++) for (let b = a; b < 6; b++) m[a][b] += row[a] * row[b]
  }
  for (let a = 0; a < 5; a++) for (let b = 0; b < a; b++) m[a][b] = m[b][a]
  for (let c = 0; c < 5; c++) {
    let pivot = c
    for (let r = c + 1; r < 5; r++) if (Math.abs(m[r][c]) > Math.abs(m[pivot][c])) pivot = r
    if (Math.abs(m[pivot][c]) < 1e-9) return null
    ;[m[c], m[pivot]] = [m[pivot], m[c]]
    for (let r = 0; r < 5; r++) if (r !== c) {
      const f = m[r][c] / m[c][c]
      for (let k = c; k < 6; k++) m[r][k] -= f * m[c][k]
    }
  }
  const [a, b, c, d, e] = m.map((line, i) => line[5] / line[i])
  const det = 4 * a * c - b * b
  if (det <= 0) return null
  const cx = (b * e - 2 * c * d) / det, cy = (b * d - 2 * a * e) / det
  const f = 1 + a * cx * cx + b * cx * cy + c * cy * cy
  const mean = (a + c) / 2, spread = Math.hypot((a - c) / 2, b / 2)
  const long2 = f / (mean - Math.sign(f) * spread), short2 = f / (mean + Math.sign(f) * spread)
  if (!(long2 > 0) || !(short2 > 0)) return null
  const angle = Math.atan2(b, a - c) / 2 + (f > 0 ? Math.PI / 2 : 0)
  return { x: cx * 50 + mx, y: cy * 50 + my, long: Math.sqrt(long2) * 50, short: Math.sqrt(short2) * 50, dx: Math.cos(angle), dy: Math.sin(angle) }
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export interface NeckPoint { x: number; y: number; ux: number; uy: number }

/** Where the neck starts: the side of the oval that touches the figure, on the way to the middle of the body. */
export function neckPoint({ data, width, height }: Pixels, head: HeadOval): NeckPoint {
  const dark = new Uint8Array(width * height)
  let mx = 0, my = 0, count = 0
  for (let i = 0; i < dark.length; i++) if (data[i * 4] < LINE) { dark[i] = 1; mx += i % width; my += Math.floor(i / width); count++ }
  const outside = floodOutside(dark, width, height)
  const far = Math.hypot(mx / count - head.x, my / count - head.y) || 1
  const bx = (mx / count - head.x) / far, by = (my / count - head.y) / far
  let ux = 0, uy = 0
  for (let ray = 0; ray < RAYS; ray++) {
    const angle = (ray / RAYS) * 2 * Math.PI
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const towards = cos * bx + sin * by
    if (towards <= 0) continue
    const edge = radiusAt(head, cos, sin) * 1.15
    const x = Math.round(head.x + cos * edge), y = Math.round(head.y + sin * edge)
    if (x < 0 || y < 0 || x >= width || y >= height || outside[y * width + x]) continue
    ux += cos * towards
    uy += sin * towards
  }
  const length = Math.hypot(ux, uy)
  if (length < 1e-6) { ux = bx; uy = by } else { ux /= length; uy /= length }
  const edge = radiusAt(head, ux, uy)
  return { x: head.x + ux * edge, y: head.y + uy * edge, ux, uy }
}

function radiusAt(head: HeadOval, cos: number, sin: number): number {
  const u = cos * head.dx + sin * head.dy, v = sin * head.dx - cos * head.dy
  return 1 / Math.hypot(u / head.long, v / head.short)
}

/** Shrinks the head towards the neck. Hands and lines close to it move along, the body stays as it is. */
export function shrinkHead({ data, width, height }: Pixels, head: HeadOval, neck: NeckPoint, scale: number): Pixels {
  const result = new Uint8ClampedArray(data)
  const cx = neck.x + (head.x - neck.x) * scale, cy = neck.y + (head.y - neck.y) * scale
  const long = head.long * scale, short = head.short * scale
  const radius = Math.sqrt(long * short)
  const reach = Math.ceil(long * 2)
  const grow = 1 / scale - 1
  for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(height - 1, cy + reach); y++) {
    for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(width - 1, cx + reach); x++) {
      const px = x - cx, py = y - cy
      const oval = Math.hypot((px * head.dx + py * head.dy) / long, (py * head.dx - px * head.dy) / short)
      const nx = x - neck.x, ny = y - neck.y
      const below = (nx * neck.ux + ny * neck.uy) / radius
      const weight = (1 - smooth(1.05, 2, oval)) * (1 - smooth(-0.1, 0.4, below))
      if (weight <= 0) continue
      const sx = Math.min(width - 1.001, Math.max(0, x + nx * grow * weight))
      const sy = Math.min(height - 1.001, Math.max(0, y + ny * grow * weight))
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0
      const i = (y0 * width + x0) * 4, o = (y * width + x) * 4
      for (let c = 0; c < 4; c++) {
        result[o + c] = (data[i + c] * (1 - fx) + data[i + 4 + c] * fx) * (1 - fy)
          + (data[i + width * 4 + c] * (1 - fx) + data[i + width * 4 + 4 + c] * fx) * fy
      }
    }
  }
  return { data: result, width, height }
}

/** Upright bodies are drawn this much narrower. */
export const SLIM = 1.08

/** How much smaller the head gets. Seen from below it is small already; sitting poses are drawn with the largest heads. */
export function headScale({ 角度: angle, 分类: position }: Pick<PoseItem, '角度' | '分类'>): number {
  if (angle === '仰视') return 0.92
  return position.startsWith('站') || position.startsWith('立位') ? 0.85 : 0.8
}

/** The rectangle around everything that is drawn. */
export function figureBox({ data, width, height }: Pixels): { x: number; y: number; width: number; height: number } | null {
  let left = width, right = -1, top = height, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 1] > 170) continue
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = y
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

/**
 * The ends of the body that are farthest from the head in a drawing, for a standing, sitting or lying person the feet.
 * The second one is left out when it is close to the first or much nearer to the head.
 */
export function farthest({ data, width, height }: Pixels, head: { x: number; y: number }, size: number): { x: number; y: number }[] {
  const ink: { x: number; y: number; far: number }[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 1] < 120) ink.push({ x, y, far: Math.hypot(x - head.x, y - head.y) })
  }
  const last = (spots: typeof ink) => spots.reduce<(typeof ink)[number] | null>((best, spot) => (best && best.far >= spot.far ? best : spot), null)
  const first = last(ink)
  if (!first) return []
  const second = last(ink.filter((spot) => spot.far > first.far * 0.75 && Math.hypot(spot.x - first.x, spot.y - first.y) > size))
  return [first, ...(second ? [second] : [])].map(({ x, y }) => ({ x, y }))
}

/** Outlines and joints have a dark core, helper lines on the body do not. */
const DARK = 90
/** In pixels of a drawing that is 1024 high: the soft edge of an outline stays. */
const EDGE = 4

/**
 * Removes the thin gray lines that show the volume of the limbs. The model took those around a thigh for straps and
 * strips of fabric. On the head they tell where the face points, so they stay there.
 */
export function withoutHelperLines({ data, width, height }: Pixels, head: HeadOval | null): Pixels {
  const reach = Math.max(1, Math.round((EDGE * height) / 1024))
  const keep = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 1] >= DARK) continue
      for (let ny = Math.max(0, y - reach); ny <= Math.min(height - 1, y + reach); ny++) {
        keep.fill(1, ny * width + Math.max(0, x - reach), ny * width + Math.min(width - 1, x + reach) + 1)
      }
    }
  }
  const result = new Uint8ClampedArray(data)
  for (let i = 0; i < keep.length; i++) {
    if (keep[i]) continue
    if (head) {
      const x = (i % width) - head.x, y = Math.floor(i / width) - head.y
      if (Math.hypot((x * head.dx + y * head.dy) / head.long, (y * head.dx - x * head.dy) / head.short) < 1.1) continue
    }
    result.fill(255, i * 4, i * 4 + 4)
  }
  return { data: result, width, height }
}
