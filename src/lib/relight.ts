// Lights the gray body in its room before the image model sees it. The model copies the light it sees, but mixes up left
// and right in words: "the left side of the face" can be that of the picture or that of the person.
import { isBounced, type LightReading, mainSide } from '@/lib/lightSetup'
import type { Vec3 } from '@/lib/bodyCamera'
import type { Pixels } from '@/lib/roomCamera'

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toByte = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055))
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255))

/** From the surface to the light: x is the right edge of the picture, y up, z the camera. */
const direction = (side: number, height: number): Vec3 => {
  const [a, h] = [(side * Math.PI) / 180, (height * Math.PI) / 180]
  return [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)]
}

interface Beam { to: Vec3; power: number; wrap: number }

/** The gray of the body in full light. */
const BODY = 0.34
const RIM_SIDE = 145

export function beams(light: LightReading): { list: Beam[]; fill: number } {
  const wrap = light.hard ? 0 : 0.2
  if (isBounced(light)) return { list: [{ to: direction(mainSide(light), 35), power: 2.2, wrap: 0 }, { to: direction(light.side, Math.max(-10, light.height)), power: 0.35, wrap: 0.5 }], fill: 0.22 }
  const rims = light.back === 'both' ? [-RIM_SIDE, RIM_SIDE] : light.back === 'none' ? [] : [light.back === 'right' ? RIM_SIDE : -RIM_SIDE]
  return {
    list: [
      light.even ? { to: direction(0, 10), power: 0.6, wrap: 0.6 } : { to: direction(light.side, light.height), power: 1, wrap },
      ...rims.map((side) => ({ to: direction(side, 30), power: 3, wrap: 0 })),
    ],
    fill: light.even ? 0.45 : Math.min(0.5, 0.75 * 2 ** -light.stops),
  }
}

/** A dark setup leaves this much of the light of the room. Bright patches of sun lose more of it than the walls. */
const DIM = 0.1
const dimmed = (v: number) => (DIM * v) / (0.5 + v)

/** `normals` shows the direction of every surface of the body, and black where there is none. */
export function relight({ data, width, height }: Pixels, normals: Pixels, light: LightReading): Pixels {
  const result = new Uint8ClampedArray(data)
  const { list, fill } = beams(light)
  const dim = light.backdrop === 'dark'
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [normals.data[i], normals.data[i + 1], normals.data[i + 2]]
    if (r + g + b < 60) {
      if (dim) for (let k = 0; k < 3; k++) result[i + k] = toByte(dimmed(LINEAR[data[i + k]]))
      continue
    }
    const n = [r / 127.5 - 1, g / 127.5 - 1, b / 127.5 - 1]
    const size = Math.hypot(...n) || 1
    const lit = list.reduce((sum, { to, power, wrap }) => sum + power * Math.max(0, ((n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / size + wrap) / (1 + wrap)), fill)
    result[i] = result[i + 1] = result[i + 2] = toByte(BODY * lit)
  }
  return { data: result, width, height }
}
