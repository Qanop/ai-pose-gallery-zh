// Puts the person of a photo into another place without changing them. The image model only draws what is around the
// person. The person in the final picture is made of the pixels of the photo, in the light of the new place.
import type { Pixels } from '@/lib/roomCamera'

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255))
const toByte = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055)
const step = (from: number, to: number, v: number) => { const x = Math.min(1, Math.max(0, (v - from) / (to - from))); return x * x * (3 - 2 * x) }

/** One value for every pixel, 0 to 1. */
export interface Mask { data: Float32Array; width: number; height: number }

/** Between two pixels the value in between, at the edge the edge itself. */
export function resizeMask({ data, width, height }: Mask, toWidth: number, toHeight: number): Mask {
  if (width === toWidth && height === toHeight) return { data, width, height }
  const out = new Float32Array(toWidth * toHeight)
  for (let y = 0; y < toHeight; y++) {
    const fy = Math.min(height - 1, Math.max(0, ((y + 0.5) * height) / toHeight - 0.5)), y0 = Math.floor(fy), y1 = Math.min(height - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < toWidth; x++) {
      const fx = Math.min(width - 1, Math.max(0, ((x + 0.5) * width) / toWidth - 0.5)), x0 = Math.floor(fx), x1 = Math.min(width - 1, x0 + 1), wx = fx - x0
      out[y * toWidth + x] = (data[y0 * width + x0] * (1 - wx) + data[y0 * width + x1] * wx) * (1 - wy) + (data[y1 * width + x0] * (1 - wx) + data[y1 * width + x1] * wx) * wy
    }
  }
  return { data: out, width: toWidth, height: toHeight }
}

/** Mean of the square around every pixel, three times: close to a soft lens blur. */
export function blurMask({ data, width, height }: Mask, radius: number): Mask {
  const r = Math.max(1, Math.round(radius))
  let from = data
  for (let round = 0; round < 3; round++) for (const across of [true, false]) {
    const to = new Float32Array(from.length)
    const [lines, length, next, line] = across ? [height, width, 1, width] : [width, height, width, 1]
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => from[l * line + Math.min(length - 1, Math.max(0, i)) * next]
      let sum = 0
      for (let i = -r; i <= r; i++) sum += at(i)
      for (let i = 0; i < length; i++) { to[l * line + i * next] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r) }
    }
    from = to
  }
  return { data: from, width, height }
}

// --- Cutting out -----------------------------------------------------------------------------------------------

/** The color that the image model puts behind the person. Green clothes need another one. */
export type Screen = 'green' | 'magenta'
export const SCREEN_NAMES: Record<Screen, string> = { green: 'pure green (#00FF00)', magenta: 'pure magenta (#FF00FF)' }

/** How much of the picture has the color of the screen already. */
export function screenFor({ data }: Pick<Pixels, 'data'>): Screen {
  let green = 0
  for (let i = 0; i < data.length; i += 4) if (data[i + 1] > 60 && data[i + 1] > data[i] * 1.35 && data[i + 1] > data[i + 2] * 1.35) green++
  return green > data.length / 4 * 0.02 ? 'magenta' : 'green'
}

/** Parts that are this much smaller than the person are dirt: raindrops, crumbs, letters. */
const DIRT = 0.02

/** Where the person is, read from the copy with the plain screen. Null when there is nobody, or no screen. */
export function readScreen({ data, width, height }: Pixels, screen: Screen): Mask | null {
  const mask = new Float32Array(width * height)
  for (let i = 0; i < mask.length; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    // Shadows on the screen are dark green, so only the share of the color counts.
    const colored = screen === 'green' ? (g - Math.max(r, b)) / Math.max(40, g) : (Math.min(r, b) - g) / Math.max(40, Math.min(r, b))
    mask[i] = 1 - step(0.12, 0.42, colored)
  }
  const parts = new Int32Array(mask.length)
  const sizes = [0]
  const open: number[] = []
  for (let start = 0; start < mask.length; start++) {
    if (parts[start] || mask[start] < 0.5) continue
    const id = sizes.length
    let size = 0
    parts[start] = id
    open.push(start)
    while (open.length) {
      const i = open.pop()!, x = i % width
      size++
      for (const n of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (n >= 0 && n < mask.length && !parts[n] && mask[n] >= 0.5) { parts[n] = id; open.push(n) }
    }
    sizes.push(size)
  }
  const largest = Math.max(...sizes)
  const share = sizes.reduce((sum, size) => sum + size, 0) / mask.length
  if (largest < mask.length * 0.01 || share > 0.97) return null
  const kept = new Float32Array(mask.length)
  for (let i = 0; i < mask.length; i++) if (parts[i] && sizes[parts[i]] >= largest * DIRT) kept[i] = 1
  // Soft edges and single hairs belong to the part they touch.
  const near = blurMask({ data: kept, width, height }, Math.max(2, width * 0.004)).data
  for (let i = 0; i < mask.length; i++) if (!kept[i]) mask[i] *= step(0.02, 0.15, near[i])
  return { data: mask, width, height }
}

// --- Putting together ------------------------------------------------------------------------------------------

/** The photo on another picture of the same size, or on one color. */
export function montage(photo: Pixels, mask: Mask, behind: Pixels | readonly [number, number, number]): Pixels {
  const { width, height } = photo
  const cover = resizeMask(mask, width, height).data
  const plain = Array.isArray(behind) ? behind as number[] : null
  const colors = cleanEdge(photo, cover)
  const out = new Uint8ClampedArray(photo.data.length)
  for (let i = 0; i < cover.length; i++) {
    for (let k = 0; k < 3; k++) {
      const under = plain ? plain[k] : (behind as Pixels).data[i * 4 + k]
      out[i * 4 + k] = under + (colors[i * 4 + k] - under) * cover[i]
    }
    out[i * 4 + 3] = 255
  }
  return { data: out, width, height }
}

/** Half see-through pixels still have the color of the old place. They get that of the person next to them. */
export function cleanEdge({ data, width, height }: Pixels, cover: Float32Array): Uint8ClampedArray {
  const sure = Float32Array.from(cover, (v) => (v > 0.97 ? 1 : 0))
  const radius = Math.max(1, width * 0.003)
  const weight = blurMask({ data: sure, width, height }, radius).data
  const out = new Uint8ClampedArray(data)
  for (let k = 0; k < 3; k++) {
    const sum = blurMask({ data: sure.map((v, i) => v * data[i * 4 + k]), width, height }, radius).data
    for (let i = 0; i < cover.length; i++) if (cover[i] > 0 && !sure[i] && weight[i] > 0.01) out[i * 4 + k] = sum[i] / weight[i]
  }
  return out
}

/** The light is compared on small pictures: it changes slowly, details do not count. */
const LIGHT_SIDE = 320

function shrink({ data, width, height }: Pixels, w: number, h: number): Float32Array[] {
  const sums = [0, 1, 2].map(() => new Float32Array(w * h)), count = new Float32Array(w * h)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, at = Math.min(h - 1, Math.floor((y * h) / height)) * w + Math.min(w - 1, Math.floor((x * w) / width))
    count[at]++
    for (let k = 0; k < 3; k++) sums[k][at] += LINEAR[data[i + k]]
  }
  for (const sum of sums) for (let i = 0; i < sum.length; i++) sum[i] /= count[i] || 1
  return sums
}

/**
 * How alike the person is in both pictures, from about 0 to 1, whatever the light. Low when the model moved the person or
 * drew somebody else: then the photo does not cover its drawing.
 */
export function sameShape(photo: Pixels, drawn: Pixels, mask: Mask): number {
  const w = Math.min(200, photo.width, drawn.width), h = Math.max(1, Math.min(photo.height, drawn.height, Math.round((w * photo.height) / photo.width)))
  const cover = resizeMask(mask, w, h)
  const gray = [photo, drawn].map((picture) => { const [r, g, b] = shrink(picture, w, h); return { data: Float32Array.from(r, (v, i) => Math.sqrt(0.21 * v + 0.72 * g[i] + 0.07 * b[i])), width: w, height: h } })
  // Without the slow changes, which are light.
  const [a, b] = gray.map((mask) => { const soft = blurMask(mask, 4).data; return mask.data.map((v, i) => v - soft[i]) })
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) if (cover.data[i] > 0.9) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2 }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0
}

const MOST_LIGHT = 2.2

/**
 * `drawn` is the finished picture of the image model with the person in the new place. The person in it is replaced by the
 * photo. `light` from 0 to 1 is how much of the light on the drawn person the photo takes over.
 */
export function restorePerson(photo: Pixels, drawn: Pixels, mask: Mask, light: number): Pixels {
  const { width, height } = photo
  const scale = Math.min(1, LIGHT_SIDE / Math.max(width, height)), w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
  const small = resizeMask(blurMask(mask, mask.width / w / 2), w, h)
  const inside = small.data.map((v) => (v > 0.9 ? 1 : 0))
  const radius = Math.max(w, h) * 0.03
  const weight = blurMask({ data: inside, width: w, height: h }, radius).data
  const [before, after] = [shrink(photo, w, h), shrink(drawn, w, h)]
  const gains = [0, 1, 2].map((k) => {
    const [a, b] = [before, after].map((colors) => blurMask({ data: colors[k].map((v, i) => v * inside[i]), width: w, height: h }, radius).data)
    const gain = a.map((v, i) => (weight[i] > 0.001 ? Math.min(MOST_LIGHT, Math.max(1 / MOST_LIGHT, (b[i] + 0.004 * weight[i]) / (v + 0.004 * weight[i]))) ** light : 1))
    return resizeMask({ data: gain, width: w, height: h }, width, height).data
  })
  const cover = resizeMask(mask, width, height)
  // The outermost edge and loose hairs stay as drawn: there the new place already shines through.
  const soft = blurMask(cover, Math.max(1, width * 0.0012)).data
  const out = new Uint8ClampedArray(photo.data.length)
  for (let i = 0; i < soft.length; i++) {
    const own = step(0.62, 0.98, soft[i])
    for (let k = 0; k < 3; k++) {
      const v = LINEAR[photo.data[i * 4 + k]] * gains[k][i]
      // Highlights fade to white instead of being cut off.
      const lit = own ? toByte(v <= 0.8 ? v : 0.8 + 0.2 * (1 - Math.exp(-(v - 0.8) / 0.2))) : 0
      out[i * 4 + k] = drawn.data[i * 4 + k] * (1 - own) + lit * own
    }
    out[i * 4 + 3] = 255
  }
  return { data: out, width, height }
}
