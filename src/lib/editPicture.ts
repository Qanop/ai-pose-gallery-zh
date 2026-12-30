// Changes to a part of a photo. The image model only gets that part, enlarged, so it has all its pixels for a hand or a
// face, and only the painted area of its answer is used. Everything else stays as it is, pixel for pixel.
import type { Pixels } from '@/lib/roomCamera'
import { blurMask, type Mask, resizeMask } from '@/lib/swapPicture'

export interface Box { x: number; y: number; width: number; height: number }

/** What a person sees around a spot says what belongs there. */
const AROUND = 0.7
/** Smaller parts would be enlarged until only blur is left. */
const SMALLEST = 0.22

/** The painted area with enough of the photo around it, in pixels of a picture of the given size. Null when nothing is painted. */
export function partBox({ data, width, height }: Mask, toWidth: number, toHeight: number): Box | null {
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[y * width + x] > 0.3) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  if (right < 0) return null
  const zoom = toWidth / width, long = Math.max(toWidth, toHeight)
  const [w, h] = [(right - left + 1) * zoom, (bottom - top + 1) * zoom]
  const free = Math.max(w, h) * AROUND
  // Never longer than 2:1, the model draws best near a square.
  const size = Math.max(long * SMALLEST, w + free, h + free)
  const [bw, bh] = [Math.min(toWidth, Math.max(w + free, size / 1.5)), Math.min(toHeight, Math.max(h + free, size / 1.5))]
  const x = Math.min(toWidth - bw, Math.max(0, (left * zoom) + w / 2 - bw / 2)), y = Math.min(toHeight - bh, Math.max(0, (top * zoom) + h / 2 - bh / 2))
  return { x: Math.round(x), y: Math.round(y), width: Math.round(bw), height: Math.round(bh) }
}

export function cutBox({ data, width }: Pixels, box: Box): Pixels {
  const out = new Uint8ClampedArray(box.width * box.height * 4)
  for (let y = 0; y < box.height; y++) out.set(data.subarray(((y + box.y) * width + box.x) * 4, ((y + box.y) * width + box.x + box.width) * 4), y * box.width * 4)
  return { data: out, width: box.width, height: box.height }
}

/** Wider than painted, so the border lies on untouched parts, and soft. `size` is the long side of the picture. */
export function softBorder(mask: Mask, share = 0.006): Mask {
  const radius = Math.max(1, Math.max(mask.width, mask.height) * share)
  const wide = blurMask({ ...mask, data: Float32Array.from(mask.data, (v) => (v > 0.3 ? 1 : 0)) }, radius)
  return { ...wide, data: wide.data.map((v) => Math.min(1, v * 2.2)) }
}

/** The mask of the whole photo as seen in a part of it. */
export function maskIn(mask: Mask, box: Box, fullWidth: number, fullHeight: number): Mask {
  const out = new Float32Array(box.width * box.height)
  const full = resizeMaskPart(mask, box, fullWidth, fullHeight)
  out.set(full)
  return { data: out, width: box.width, height: box.height }
}
function resizeMaskPart({ data, width, height }: Mask, box: Box, fullWidth: number, fullHeight: number): Float32Array {
  const out = new Float32Array(box.width * box.height)
  for (let y = 0; y < box.height; y++) {
    const fy = Math.min(height - 1, Math.max(0, ((y + box.y + 0.5) * height) / fullHeight - 0.5)), y0 = Math.floor(fy), y1 = Math.min(height - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < box.width; x++) {
      const fx = Math.min(width - 1, Math.max(0, ((x + box.x + 0.5) * width) / fullWidth - 0.5)), x0 = Math.floor(fx), x1 = Math.min(width - 1, x0 + 1), wx = fx - x0
      out[y * box.width + x] = (data[y0 * width + x0] * (1 - wx) + data[y0 * width + x1] * wx) * (1 - wy) + (data[y1 * width + x0] * (1 - wx) + data[y1 * width + x1] * wx) * wy
    }
  }
  return out
}

/**
 * Puts the drawn part back. The model makes everything a little brighter or warmer; the ring around the painted area is the
 * same in both pictures and says by how much.
 */
export function pastePart(photo: Pixels, part: Pixels, box: Box, mask: Mask): Pixels {
  const cover = maskIn(mask, box, photo.width, photo.height).data
  const old = [0, 0, 0], fresh = [0, 0, 0]
  let count = 0
  for (let i = 0; i < cover.length; i++) {
    if (cover[i] > 0.02) continue
    const at = ((Math.floor(i / box.width) + box.y) * photo.width + (i % box.width) + box.x) * 4
    for (let k = 0; k < 3; k++) { old[k] += photo.data[at + k]; fresh[k] += part.data[i * 4 + k] }
    count++
  }
  const shift = old.map((v, k) => (count > cover.length * 0.05 ? Math.min(1.25, Math.max(0.8, (v + count) / (fresh[k] + count))) : 1))
  const data = new Uint8ClampedArray(photo.data)
  for (let i = 0; i < cover.length; i++) {
    if (!cover[i]) continue
    const at = ((Math.floor(i / box.width) + box.y) * photo.width + (i % box.width) + box.x) * 4
    for (let k = 0; k < 3; k++) data[at + k] = photo.data[at + k] * (1 - cover[i]) + part.data[i * 4 + k] * shift[k] * cover[i]
  }
  return { data, width: photo.width, height: photo.height }
}

/** One picture over another of the same size, where the mask is. */
export function blendMasked(under: Pixels, over: Pixels, mask: Mask): Pixels {
  const cover = resizeMask(mask, under.width, under.height).data
  const data = new Uint8ClampedArray(under.data)
  for (let i = 0; i < cover.length; i++) if (cover[i]) for (let k = 0; k < 3; k++) data[i * 4 + k] = under.data[i * 4 + k] + (over.data[i * 4 + k] - under.data[i * 4 + k]) * cover[i]
  return { data, width: under.width, height: under.height }
}

/** Brings the colors of a drawing close to the photo where both show the same, and carries that on to where only the drawing is. */
export function followColors(drawn: Pixels, photo: Pixels, known: Uint8Array): Pixels {
  const { width, height } = drawn, CELLS = 24, cell = Math.max(width, height) / CELLS
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell)
  const sums = new Float32Array(cols * rows * 4)
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    const i = y * width + x
    if (!known[i]) continue
    const at = (Math.floor(y / cell) * cols + Math.floor(x / cell)) * 4
    for (let k = 0; k < 3; k++) sums[at + k] += photo.data[i * 4 + k] - drawn.data[i * 4 + k]
    sums[at + 3]++
  }
  // Every cell takes the mean of all known ones, the near ones count most.
  const change = new Float32Array(cols * rows * 3)
  const full = (cell * cell) / 4
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let weight = 0
    const mean = [0, 0, 0]
    for (let v = 0; v < rows; v++) for (let u = 0; u < cols; u++) {
      const at = (v * cols + u) * 4, count = sums[at + 3]
      if (!count) continue
      const near = Math.min(1, count / full) / (0.6 + (u - x) ** 2 + (v - y) ** 2) ** 1.5
      for (let k = 0; k < 3; k++) mean[k] += (sums[at + k] / count) * near
      weight += near
    }
    for (let k = 0; k < 3; k++) change[(y * cols + x) * 3 + k] = weight ? Math.max(-40, Math.min(40, mean[k] / weight)) : 0
  }
  const data = new Uint8ClampedArray(drawn.data)
  for (let y = 0; y < height; y++) {
    const fy = Math.min(rows - 1, Math.max(0, y / cell - 0.5)), y0 = Math.floor(fy), y1 = Math.min(rows - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(cols - 1, Math.max(0, x / cell - 0.5)), x0 = Math.floor(fx), x1 = Math.min(cols - 1, x0 + 1), wx = fx - x0
      for (let k = 0; k < 3; k++) data[(y * width + x) * 4 + k] += (change[(y0 * cols + x0) * 3 + k] * (1 - wx) + change[(y0 * cols + x1) * 3 + k] * wx) * (1 - wy) + (change[(y1 * cols + x0) * 3 + k] * (1 - wx) + change[(y1 * cols + x1) * 3 + k] * wx) * wy
    }
  }
  return { data, width, height }
}
