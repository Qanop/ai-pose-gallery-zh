import type { Pixels } from '@/lib/roomCamera'

/** Two neighbors on the body whose surfaces point this differently belong to different parts (cosine). */
const FOLD = 0.8
const INK = 36

const onBody = ({ data }: Pixels, i: number) => data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2] > 24

/** White where the body is, else black. */
export function silhouette(normals: Pixels): Pixels {
  const data = new Uint8ClampedArray(normals.data.length)
  for (let i = 0; i < data.length / 4; i++) {
    data.fill(onBody(normals, i) ? 255 : 0, i * 4, i * 4 + 3)
    data[i * 4 + 3] = 255
  }
  return { data, width: normals.width, height: normals.height }
}

/**
 * The 3D body redrawn like a pose of the library: white, with dark lines around it and where one part passes in front of
 * another. From a shaded body the image model made people with three shoes. `normals` is black where there is no body.
 */
export function outlineBody(normals: Pixels): Pixels {
  const { width, height, data: map } = normals
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const direction = (i: number) => [map[i * 4] / 127.5 - 1, map[i * 4 + 1] / 127.5 - 1, map[i * 4 + 2] / 127.5 - 1]
  // Lines of the library drawings are about 1/350 of the height.
  const reach = Math.max(1, Math.round(height / 600))
  for (let y = reach; y < height - reach; y++) {
    for (let x = reach; x < width - reach; x++) {
      const i = y * width + x
      if (!onBody(normals, i)) continue
      const [a, b, c] = direction(i)
      for (const next of [i - reach, i + reach, i - reach * width, i + reach * width]) {
        const [d, e, f] = direction(next)
        if (onBody(normals, next) && (a * d + b * e + c * f) / ((Math.hypot(a, b, c) || 1) * (Math.hypot(d, e, f) || 1)) >= FOLD) continue
        data.fill(INK, i * 4, i * 4 + 3)
        break
      }
    }
  }
  return { data, width, height }
}
