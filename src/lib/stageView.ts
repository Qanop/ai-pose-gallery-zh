// Looks at the light set from anywhere and paints it, nearest faces last. No 3D library: a few hundred faces and one figure are enough.
import { drawFigure, type Lamp, roughFigure } from '@/lib/clayFigure'
import { CAMERA, EYES, type GearKind, type Stage, type StageItem, type Vec } from '@/lib/lightScene'
import { add, axes, type Color, cross, dot, middle, SPREAD, stageFaces, sub, SUN, times, unit, WARM } from '@/lib/stageMesh'
import type { Backdrop } from '@/lib/lightSetup'

/** Degrees. Turn 0 looks from the camera, 90 from the right edge of the picture; tilt 90 looks straight down. */
export interface Look { turn: number; tilt: number; zoom: number }
export interface Eye { at: Vec; right: Vec; up: Vec; front: Vec; /** Pixels per unit at distance 1. */ scale: number; width: number; height: number }
export interface Spot { x: number; y: number; far: number }

const NEAR = 0.05
const rad = (deg: number) => (deg * Math.PI) / 180

function eyeAt(at: Vec, target: Vec, view: number, width: number, height: number): Eye {
  const front = unit(sub(target, at)), right = unit(cross(front, [0, 1, 0]))
  return { at, right, up: cross(right, front), front, scale: Math.min(width, height * 1.4) / 2 / Math.tan(rad(view / 2)), width, height }
}

const VIEW = 34
/** Close enough to fill the picture, and equally far for every turn so the set does not jump while it is turned. */
export function orbit(stage: Stage, { turn, tilt, zoom }: Look, width: number, height: number): Eye {
  const points: Vec[] = [[-0.3, 0, 0], [0.3, 0, 0], [0, 1.75, 0], ...stage.items.flatMap(({ at, boom }): Vec[] => [[at[0], at[1] + 0.35, at[2]], [at[0], 0, at[2]], ...(boom ? [[1.5, 0, at[2]] as Vec] : [])])]
  const center = (axis: number) => { const all = points.map((p) => p[axis]); return (Math.min(...all) + Math.max(...all)) / 2 }
  const target: Vec = [center(0), center(1), center(2)], b = rad(Math.min(89.9, tilt))
  const from = (a: number, away: number) => eyeAt(add(target, times([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], away)), target, VIEW, width, height)
  let away = 1
  for (let i = 0; i < 12; i++) {
    const { right, up, front, scale } = from((i * Math.PI) / 6, 1)
    for (const point of points) {
      const d = sub(point, target)
      // The names above the lamps need some room.
      away = Math.max(away, (Math.abs(dot(d, right)) * scale) / (width / 2 - 34) - dot(d, front), (Math.abs(dot(d, up)) * scale) / (height / 2 - 40) - dot(d, front))
    }
  }
  return from(rad(turn), away / zoom)
}

/** What the camera of the set sees. */
export const throughCamera = ({ shot }: Stage, width: number, height: number) => eyeAt([0, CAMERA[shot].height, CAMERA[shot].away], [0, CAMERA[shot].aim, 0], 38, width, height)
/** Head and shoulders, where lights differ most. */
export const closeUp = (width: number, height: number) => eyeAt([0, EYES, 1.5], [0, 1.535, 0], 18, width, height)

const seen = (eye: Eye, point: Vec): Vec => { const d = sub(point, eye.at); return [dot(d, eye.right), dot(d, eye.up), dot(d, eye.front)] }
const flat = (eye: Eye, [x, y, z]: Vec): Spot => ({ x: eye.width / 2 + (x / z) * eye.scale, y: eye.height / 2 - (y / z) * eye.scale, far: z })
export const project = (eye: Eye, point: Vec): Spot | null => { const p = seen(eye, point); return p[2] > NEAR ? flat(eye, p) : null }

/** Cuts off what is behind the eye. */
function outline(eye: Eye, points: Vec[]): Spot[] {
  const list = points.map((point) => seen(eye, point)), result: Vec[] = []
  list.forEach((a, i) => {
    const b = list[(i + 1) % list.length]
    if (a[2] > NEAR) result.push(a)
    if (a[2] > NEAR !== b[2] > NEAR) { const n = (NEAR * 1.001 - a[2]) / (b[2] - a[2]); result.push(add(a, times(sub(b, a), n))) }
  })
  return result.map((point) => flat(eye, point))
}

const LIGHT: Partial<Record<GearKind, boolean>> = { softbox: true, window: true, head: true, sun: true, flash: true, ring: true, reflector: true }
export const shines = (item: StageItem) => Boolean(LIGHT[item.kind])

/** How bright each lamp is for the person; `stops` is the difference between both sides of the face. Exposed for the face: strong light from behind may be too bright. */
export function lamps({ items }: Stage, stops: number): Lamp[] {
  const main = items.filter(({ role }) => role === 'main').length
  const list = items.filter((item) => shines(item) && item.role !== 'background').map(({ at, role, kind }) => ({ at, soft: kind !== 'head' && kind !== 'sun' && kind !== 'flash', power: role === 'main' ? 1 / main : role === 'rim' ? 1.8 : 0.75 * 2 ** -stops }))
  const face = [-60, -30, 0, 30, 60].flatMap((side) => [0, 30].map((up) => brightness([0, 1.59, 0.09], [Math.sin(rad(side)) * Math.cos(rad(up)), Math.sin(rad(up)), Math.cos(rad(side)) * Math.cos(rad(up))], list)))
  const by = 1.05 / Math.max(0.25, ...face)
  return list.map((lamp) => ({ ...lamp, power: lamp.power * by }))
}
export const brightness = (at: Vec, out: Vec, list: Lamp[]) => list.reduce((sum, lamp) => {
  const n = dot(out, unit(sub(lamp.at, at))), wrap = lamp.soft ? 0.25 : 0
  return sum + lamp.power * Math.max(0, (n + wrap) / (1 + wrap))
}, 0.08)

const css = (color: Color, by = 1, alpha = 1) => `rgba(${color.map((v) => Math.round(Math.min(255, v * by))).join(',')},${alpha})`
const TONE: Record<Backdrop, number> = { bright: 0.9, middle: 0.5, dark: 0.2 }

export interface Label { id: string; name: string; detail?: string }
export interface Paint { stage: Stage; eye: Eye; stops: number; backdrop: Backdrop; picked?: string; labels: Label[]; texts: { side: string; height: string; away: string; tilt: string }; /** Seen through the camera there is only what the photo shows. */ photo?: boolean; font: string }
/** Outlines on the screen, to find what was clicked. */
export type Hit = { id: string; points: Spot[] }

export function paintStage(context: CanvasRenderingContext2D, { stage, eye, stops, backdrop, picked, labels, texts, photo, font }: Paint): Hit[] {
  const { width, height } = eye
  const trace = (points: Spot[]) => { points.forEach(({ x, y }, i) => (i ? context.lineTo(x, y) : context.moveTo(x, y))); context.closePath() }
  const area = (points: Vec[], fill: string) => { const spots = outline(eye, points); if (spots.length > 2) { context.beginPath(); trace(spots); context.fillStyle = fill; context.fill() } }
  const line = (points: Vec[], color: string, size: number, dash: number[] = []) => {
    context.beginPath()
    points.slice(1).forEach((to, i) => { const spots = outline(eye, [points[i], to]); if (spots.length > 1) { context.moveTo(spots[0].x, spots[0].y); context.lineTo(spots[1].x, spots[1].y) } })
    context.strokeStyle = color; context.lineWidth = size; context.setLineDash(dash); context.stroke(); context.setLineDash([])
  }

  context.fillStyle = '#17181c'
  context.fillRect(0, 0, width, height)
  // Large enough for every set; the wall ends it at the back.
  const side = 3.6, end = 4.6, wall = stage.wall
  const front = eye.at[2] > -wall
  const paintWall = () => {
    const corners: Vec[] = [[-side, 0, -wall], [side, 0, -wall], [side, 3, -wall], [-side, 3, -wall]]
    const tone = 40 + 190 * TONE[backdrop]
    if (front) area(corners, css([tone, tone, tone * 1.02]))
    line([...corners, corners[0]], front ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.5)', 1)
  }
  if (front) paintWall()
  area([[-side, 0, -wall], [side, 0, -wall], [side, 0, end], [-side, 0, end]], '#2c2e34')
  // One square is one meter.
  if (!photo) {
    for (let x = -3; x <= 3; x++) line([[x, 0, -wall], [x, 0, end]], 'rgba(255,255,255,.09)', 1)
    for (let z = Math.ceil(-wall); z <= 4; z++) line([[-side, 0, z], [side, 0, z]], 'rgba(255,255,255,.09)', 1)
  }

  const main = stage.items.filter((item) => item.role === 'main')
  context.save()
  context.beginPath()
  trace(outline(eye, [[-side, 0, -wall], [side, 0, -wall], [side, 0, end], [-side, 0, end]]))
  context.clip()
  for (const { at } of main) {
    context.beginPath()
    for (const points of roughFigure()) {
      const spots = outline(eye, points.map((p): Vec => { const n = Math.min(12, at[1] / Math.max(0.05, at[1] - p[1])); return [at[0] + (p[0] - at[0]) * n, 0.002, at[2] + (p[2] - at[2]) * n] }))
      if (spots.length < 3) continue
      // All in the same direction, or holes appear where two overlap.
      const turn = spots.reduce((sum, a, i) => { const b = spots[(i + 1) % spots.length]; return sum + a.x * b.y - b.x * a.y }, 0)
      trace(turn > 0 ? spots : spots.reverse())
    }
    context.fillStyle = `rgba(0,0,0,${main.length > 1 ? 0.22 : 0.4})`
    context.fill('nonzero')
  }
  context.restore()

  const hits: Hit[] = []
  const open = new Set(stage.items.filter(({ kind }) => kind === 'window' || kind === 'sun').map(({ id }) => id))
  const faces = stageFaces(stage)
    .filter((face) => !photo || (face.id !== undefined && open.has(face.id)))
    .map((face) => { const center = middle(face.points); return { face, center, far: Math.hypot(...sub(center, eye.at)) } })
    .filter(({ face, center }) => !face.out || dot(face.out, sub(eye.at, center)) > 0)
    .sort((a, b) => b.far - a.far)
  const paintFaces = (some: typeof faces) => some.forEach(({ face, center }) => {
    const spots = outline(eye, face.points)
    if (spots.length < 3) return
    const [a, b, c] = face.points
    const out = face.out ?? unit(cross(sub(b, a), sub(c, a)))
    const by = face.glow ? 1 : 0.6 + 0.4 * Math.abs(dot(out, unit(sub(eye.at, center)))) + (!photo && face.id !== undefined && face.id === picked ? 0.35 : 0)
    const fill = css(face.color, by, face.alpha)
    context.beginPath(); trace(spots)
    context.fillStyle = fill; context.fill()
    // Closes the hairlines between two faces.
    if (!face.alpha) { context.strokeStyle = fill; context.lineWidth = 0.7; context.stroke() }
    if (face.id) hits.push({ id: face.id, points: spots })
  })
  // Compared with the body at the same height, or a tall stand behind it would be painted over it.
  const behind = ({ center, far }: typeof faces[number]) => far > Math.hypot(...sub([0, clamp(center[1], 0, 1.7), 0], eye.at))
  paintFaces(faces.filter(behind))
  paintFigure(context, eye, lamps(stage, stops), photo ? 0 : 0.16)
  paintFaces(faces.filter((face) => !behind(face)))
  if (!front) paintWall()
  if (photo) return hits

  for (const item of stage.items) if (shines(item)) {
    const a = axes(sub(item.aim, item.at)), r = SPREAD[item.kind], end = item.role === 'background' ? 0.7 : 0.22
    const corners = (center: Vec, size: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => add(center, add(times(a.right, Math.cos((i * Math.PI) / 4) * size), times(a.up, Math.sin((i * Math.PI) / 4) * size))))
    const spots = [...corners(item.at, r), ...corners(item.aim, end)].map((p) => project(eye, p))
    if (spots.some((spot) => !spot)) continue
    context.beginPath(); trace(hull(spots as Spot[]))
    context.fillStyle = css(item.kind === 'sun' ? SUN : WARM, 1, item.id === picked ? 0.2 : item.role === 'main' ? 0.1 : 0.05)
    context.fill()
  }

  const taken: { left: number; right: number; top: number; bottom: number }[] = []
  /** Up or down to the nearest place where nothing else is written. */
  const free = (x: number, y: number, w: number, h: number) =>
    [0, -1, 1, -2, 2, -3, 3, -4, 4].map((n) => y + n * 10).find((at) => at - h / 2 > 2 && at + h / 2 < height - 2 && !taken.some((b) => x - w / 2 < b.right && x + w / 2 > b.left && at - h / 2 < b.bottom && at + h / 2 > b.top)) ?? y
  const text = (at: Vec, value: string, dy = 0) => {
    const spot = project(eye, at)
    if (!spot || !value) return
    context.font = `600 12px ${font}`
    const w = context.measureText(value).width + 10
    const x = clamp(spot.x, w / 2 + 2, width - w / 2 - 2), y = free(x, clamp(spot.y + dy, 11, height - 11), w, 18)
    context.fillStyle = 'rgba(12,12,14,.8)'; context.beginPath(); context.roundRect(x - w / 2, y - 9, w, 18, 5); context.fill()
    context.fillStyle = '#ffd666'; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(value, x, y + 0.5)
    taken.push({ left: x - w / 2, right: x + w / 2, top: y - 9, bottom: y + 9 })
  }
  // Heights cannot be seen from above.
  const above = eye.front[1] < -0.94
  const item = stage.items.find(({ id }) => id === picked)
  if (item) {
    const { at, aim } = item, gold = '#ffd666', foot: Vec = [at[0], 0.01, at[2]], away = Math.hypot(at[0], at[2])
    line([foot, at], gold, 1.5, [5, 4])
    line([[0, 0.01, 0], foot], gold, 1.5)
    if (item.role !== 'background') line([at, aim], gold, 1.5, [2, 4])
    const angle = Math.atan2(at[0], at[2]), r = Math.min(0.95, away * 0.62)
    if (Math.abs(angle) > 0.08) {
      line([[0, 0.01, 0], [0, 0.01, r + 0.25]], 'rgba(255,255,255,.55)', 1.2)
      line(Array.from({ length: 25 }, (_, i): Vec => [Math.sin((angle * i) / 24) * r, 0.01, Math.cos((angle * i) / 24) * r]), gold, 2)
      text([Math.sin(angle / 2) * r, 0.01, Math.cos(angle / 2) * r], texts.side)
    }
    text([at[0] * 0.8, 0.01, at[2] * 0.8], texts.away, 14)
    // From the side of the light: how steep it comes down on the face.
    const steep = Math.atan2(at[1] - aim[1], away)
    if (item.role !== 'camera' && item.role !== 'background' && !above && Math.abs(steep) > 0.17) {
      const to = unit([at[0], 0, at[2]]), q = Math.min(0.75, away * 0.6)
      line([aim, add(aim, times(to, q + 0.15))], 'rgba(255,255,255,.55)', 1.2)
      line(Array.from({ length: 13 }, (_, i) => add(aim, add(times(to, Math.cos((steep * i) / 12) * q), [0, Math.sin((steep * i) / 12) * q, 0]))), gold, 2)
      text(add(aim, add(times(to, Math.cos(steep / 2) * q), [0, Math.sin(steep / 2) * q, 0])), texts.tilt)
    }
    if (!above) text([at[0], at[1] * 0.42, at[2]], texts.height)
  }

  const order = labels.map((label) => ({ label, item: stage.items.find(({ id }) => id === label.id)! })).sort((a, b) => Number(b.label.id === picked) - Number(a.label.id === picked))
  for (const { label, item: { at, id, kind } } of order) {
    const spot = project(eye, [at[0], at[1] + (kind === 'softbox' ? 0.55 : kind === 'window' || kind === 'reflector' || kind === 'flag' ? 0.5 : 0.25), at[2]])
    if (!spot) continue
    context.font = `600 12px ${font}`
    const w = Math.max(context.measureText(label.name).width, label.detail ? context.measureText(label.detail).width : 0) + 14, h = label.detail ? 34 : 20
    const x = clamp(spot.x, w / 2 + 4, width - w / 2 - 4)
    const y = free(x, clamp(spot.y - h / 2, h / 2 + 4, height - h / 2 - 4), w, h)
    taken.push({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 })
    context.fillStyle = id === picked ? '#ffd666' : 'rgba(12,12,14,.78)'
    context.beginPath(); context.roundRect(x - w / 2, y - h / 2, w, h, 7); context.fill()
    context.textAlign = 'center'; context.textBaseline = 'middle'
    context.fillStyle = id === picked ? '#17181c' : '#fff'
    context.fillText(label.name, x, y + (label.detail ? -7 : 0.5))
    if (label.detail) { context.font = `500 11px ${font}`; context.globalAlpha = 0.8; context.fillText(label.detail, x, y + 8); context.globalAlpha = 1 }
    hits.push({ id, points: [{ x: x - w / 2, y: y - h / 2, far: 0 }, { x: x + w / 2, y: y - h / 2, far: 0 }, { x: x + w / 2, y: y + h / 2, far: 0 }, { x: x - w / 2, y: y + h / 2, far: 0 }] })
  }
  return hits
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

let easel: HTMLCanvasElement | undefined
function paintFigure(context: CanvasRenderingContext2D, eye: Eye, list: Lamp[], fill: number) {
  // Twice as fine as the screen on normal displays, so the outline is smooth.
  const sharp = Math.max(2, context.getTransform().a), drawn = drawFigure(eye, list, sharp, fill)
  if (!drawn) return
  easel ??= document.createElement('canvas')
  easel.width = drawn.width; easel.height = drawn.height
  easel.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(drawn.pixels.buffer), drawn.width, drawn.height), 0, 0)
  context.drawImage(easel, drawn.x / sharp, drawn.y / sharp, drawn.width / sharp, drawn.height / sharp)
}

function hull(points: Spot[]): Spot[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (list: Spot[]) => list.reduce<Spot[]>((kept, c) => {
    while (kept.length > 1) {
      const [a, b] = kept.slice(-2)
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) break
      kept.pop()
    }
    return [...kept, c]
  }, []).slice(0, -1)
  return [...half(sorted), ...half(sorted.reverse())]
}

/** The front-most thing under the pointer; `reach` helps fingers. */
export function hitAt(hits: Hit[], x: number, y: number, reach = 0): string | undefined {
  const inside = ({ points }: Hit) => points.reduce((odd, a, i) => { const b = points[(i + 1) % points.length]; return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !odd : odd }, false)
  const hit = hits.findLast(inside)
  if (hit || !reach) return hit?.id
  const near = hits.map(({ id, points }) => ({ id, far: Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y))) })).sort((a, b) => a.far - b.far)[0]
  return near && near.far < reach ? near.id : undefined
}
