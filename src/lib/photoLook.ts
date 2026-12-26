// Brightness and color of a photo, and the edit that brings another photo close to them.
import type { Pixels } from '@/lib/roomCamera'

/** Sliders as in photo editors: exposure in stops, all others from -100 to 100. */
export interface Edit { exposure: number; contrast: number; highlights: number; shadows: number; temperature: number; tint: number; saturation: number }
export const NO_EDIT: Edit = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, temperature: 0, tint: 0, saturation: 0 }

export interface Look {
  /** Brightness from the darkest to the brightest parts, 0 to 1. */
  tones: number[]
  /** Red against blue, and green against both, in stops, where the photo is nearly gray. Null without such a place. */
  cast: { warm: number; green: number } | null
  /** How colorful it is without that cast. */
  chroma: number
}

const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const DECODED = Float32Array.from({ length: 256 }, (_, v) => decode(v / 255))
const bright = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

const STEPS = 11
const quantiles = (values: number[]) => { const list = [...values].sort((a, b) => a - b); return Array.from({ length: STEPS }, (_, i) => list[Math.round((0.02 + (0.96 * i) / (STEPS - 1)) * (list.length - 1))]) }

export function measureLook({ data }: Pick<Pixels, 'data'>): Look {
  const tones: number[] = []
  const colors: [warm: number, green: number][] = []
  const step = Math.max(1, Math.floor(data.length / 4 / 40_000)) * 4
  for (let i = 0; i + 3 < data.length; i += step) {
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]
    const y = bright(r, g, b)
    tones.push(y)
    if (y < 0.15 || y > 0.93 || !Math.min(r, g, b)) continue
    const [lr, lg, lb] = [DECODED[data[i]], DECODED[data[i + 1]], DECODED[data[i + 2]]]
    colors.push([Math.log2(lr / lb), Math.log2(lg / Math.sqrt(lr * lb))])
  }
  const cast = findCast(colors, tones.length)
  const gains = cast ? [2 ** (-cast.warm / 2), 2 ** -cast.green, 2 ** (cast.warm / 2)] : [1, 1, 1]
  let chroma = 0
  for (let i = 0; i + 3 < data.length; i += step) {
    const color = gains.map((gain, c) => Math.min(1, encode(DECODED[data[i + c]] * gain)))
    chroma += Math.max(...color) - Math.min(...color)
  }
  return { tones: quantiles(tones), cast, chroma: chroma / tones.length }
}

/**
 * The color of what should be gray. Under yellow lamps a white wall is not gray at all, so this looks for the place where
 * most colors meet, and prefers one near gray: a wooden room is brown under any light.
 */
function findCast(colors: [warm: number, green: number][], total: number): Look['cast'] {
  const around = (at: { warm: number; green: number }) => {
    let warm = 0, green = 0, count = 0
    for (const [w, g] of colors) if (Math.abs(w - at.warm) < 0.4 && Math.abs(g - at.green) < 0.25) { warm += w; green += g; count++ }
    return { warm: warm / count, green: green / count, count }
  }
  let best = { warm: 0, green: 0, score: 0 }
  for (let warm = -1.8; warm < 1.9; warm += 0.3) for (const green of [-0.3, 0, 0.3]) {
    const score = around({ warm, green }).count * Math.exp(-((warm / 1.4) ** 2) - (green / 0.35) ** 2)
    if (score > best.score) best = { warm, green, score }
  }
  let at = around(best)
  if (at.count < total * 0.02) return null
  for (let round = 0; round < 10; round++) at = around(at)
  return { warm: at.warm, green: at.green }
}

/** One step of temperature or tint, in stops. */
const WARM = 0.01, GREEN = 0.006

/** Contrast, highlights and shadows on the brightness that is seen; never turns a brighter part darker than a darker one. */
function toneCurve({ contrast, highlights, shadows }: Edit): (y: number) => number {
  const table = new Float32Array(1025)
  let last = 0
  for (let i = 0; i <= 1024; i++) {
    const y = i / 1024
    const v = y + (contrast / 100) * 0.45 * (y - 0.5) * 4 * y * (1 - y) * 1.6 + (shadows / 100) * 0.9 * y * (1 - y) ** 3 * 1.6 + (highlights / 100) * 0.9 * y ** 3 * (1 - y) * 1.6
    last = Math.max(last, Math.min(1, Math.max(0, v)))
    table[i] = last
  }
  return (y) => table[Math.round(Math.min(1, Math.max(0, y)) * 1024)]
}

/** Brightness above white fades instead of being cut off. */
const roll = (v: number) => (v <= 0.8 ? v : 0.8 + 0.2 * (1 - Math.exp(-(v - 0.8) / 0.2)))

const seen = (y: number, exposure: number) => (exposure > 0 ? roll(encode(decode(y) * 2 ** exposure)) : encode(decode(y) * 2 ** exposure))

export function applyEdit({ data, width, height }: Pixels, edit: Edit): Pixels {
  const out = new Uint8ClampedArray(data.length)
  const curve = toneCurve(edit)
  const tinted = [2 ** ((edit.temperature * WARM) / 2), 2 ** (-edit.tint * GREEN), 2 ** ((-edit.temperature * WARM) / 2)] as const
  // Another color must not make the photo brighter or darker.
  const gain = 2 ** edit.exposure / bright(...tinted)
  const gains = tinted.map((k) => k * gain)
  // Every channel only has 256 values, so the slow part is done once.
  const channel = gains.map((k) => Float32Array.from({ length: 256 }, (_, v) => { const x = encode(DECODED[v] * k); return edit.exposure > 0 ? roll(x) : x }))
  const color = 1 + edit.saturation / 100
  for (let i = 0; i < data.length; i += 4) {
    const r = channel[0][data[i]], g = channel[1][data[i + 1]], b = channel[2][data[i + 2]]
    const y = bright(r, g, b)
    const v = curve(y)
    // Lifting shadows keeps their color, and does not make noise out of black.
    const scale = y > 0.02 ? v / y : 1
    out[i] = (v + (r * scale - v) * color) * 255
    out[i + 1] = (v + (g * scale - v) * color) * 255
    out[i + 2] = (v + (b * scale - v) * color) * 255
    out[i + 3] = data[i + 3]
  }
  return { data: out, width, height }
}

const LIMITS: Record<'exposure' | 'contrast' | 'highlights' | 'shadows', { max: number; cost: number }> = {
  exposure: { max: 1.2, cost: 0.03 }, contrast: { max: 40, cost: 0.03 }, highlights: { max: 60, cost: 0.03 }, shadows: { max: 60, cost: 0.03 },
}
const clamp = (v: number, max: number) => Math.min(max, Math.max(-max, v))

/**
 * A moderate edit that brings `mine` close to the brightness and color of `goal`. `faces` are the brightness of both
 * faces in stops: a face is never made brighter than the other one, because skin loses its detail first.
 */
export function suggestEdit(mine: Look, goal: Look, faces?: { mine: number; goal: number }): Edit {
  const brighter = faces ? Math.max(0, faces.goal - faces.mine) : Infinity
  let edit = { ...NO_EDIT }
  const error = (test: Edit) => {
    const curve = toneCurve(test)
    let sum = 0
    mine.tones.forEach((y, i) => { sum += (curve(seen(y, test.exposure)) - goal.tones[i]) ** 2 })
    for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) sum += LIMITS[key].cost * (test[key] / LIMITS[key].max) ** 2
    return sum
  }
  let best = error(edit)
  for (let size = 0.5; size > 0.01; size /= 2) for (let round = 0; round < 6; round++) for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) for (const way of [-1, 1]) {
    const next = { ...edit, [key]: Math.min(key === 'exposure' ? brighter : Infinity, clamp(edit[key] + way * size * LIMITS[key].max, LIMITS[key].max)) }
    const value = error(next)
    if (value < best) { best = value; edit = next }
  }
  if (mine.cast && goal.cast) {
    edit.temperature = clamp((goal.cast.warm - mine.cast.warm) / WARM, 100)
    edit.tint = clamp((mine.cast.green - goal.cast.green) / GREEN, 50)
  }
  if (mine.chroma > 0.01) edit.saturation = clamp((goal.chroma / mine.chroma - 1) * 50, 30)
  return scaleEdit(edit, 100)
}

/** A part of the edit, in values fit for a slider. */
export const scaleEdit = (edit: Edit, percent: number): Edit =>
  Object.fromEntries(Object.entries(edit).map(([key, value]) => [key, key === 'exposure' ? Math.round(value * percent / 5) / 20 || 0 : Math.round((value * percent) / 100) || 0])) as unknown as Edit
