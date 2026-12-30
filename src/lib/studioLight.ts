// New lamps on a finished photo. The direction of every surface is known from MoGe, so light is calculated like in a 3D
// program and laid over the pixels of the photo. Nothing is drawn again.
import type { Vec3 } from '@/lib/bodyCamera'
import type { LightReading } from '@/lib/lightSetup'
import { beams } from '@/lib/relight'
import type { Pixels } from '@/lib/roomCamera'
import { blurMask, type Mask, resizeMask } from '@/lib/swapPicture'

export interface Lamp {
  id: string
  /** Seen from above: 0 is the camera, 90 the right edge of the picture, 180 straight behind the person. */
  side: number
  height: number
  color: string
  /** Percent. */
  power: number
  /** 0 is a bare lamp, 100 a very large softbox. */
  soft: number
}
export interface StudioLight {
  lamps: Lamp[]
  /** What is left of the light in the photo, on the person and on the place. */
  person: number
  place: number
  /** A color filter on all lamps of the place. */
  placeColor: string
  placeTint: number
}
export const NO_LIGHT: StudioLight = { lamps: [], person: 100, place: 100, placeColor: '#4f7dff', placeTint: 0 }
export const MOST_LAMPS = 8

const lamp = (side: number, height: number, power: number, color = '#ffffff', soft = 50): Lamp => ({ id: `${side}|${height}|${color}`, side, height, color, power, soft })
/** Where a photographer would put the next one. */
export const LAMP_PLACES = [
  { id: 'front', label: '前方主光', lamp: lamp(-40, 35, 80, '#ffffff', 65) },
  { id: 'fill', label: '侧面补光', lamp: lamp(60, 15, 35, '#ffffff', 90) },
  { id: 'back', label: '后方轮廓光', lamp: lamp(135, 25, 130, '#ffffff', 30) },
  { id: 'behind', label: '正后方', lamp: lamp(180, 15, 130, '#ffffff', 30) },
  { id: 'top', label: '顶光', lamp: lamp(0, 80, 60, '#ffffff', 60) },
] as const
export const newLamp = (place: (typeof LAMP_PLACES)[number]): Lamp => ({ ...place.lamp, id: crypto.randomUUID() })

const look = (person: number, place: number, lamps: Lamp[], placeColor = '#4f7dff', placeTint = 0): StudioLight => ({ lamps, person, place, placeColor, placeTint })
export type LightLook = { id: string; label: string; light: StudioLight }
export const LIGHT_LOOKS: LightLook[] = [
  { id: 'soft', label: '柔和影棚光', light: look(62, 85, [lamp(-40, 30, 70, '#ffffff', 90)]) },
  { id: 'drama', label: '暗调轮廓', light: look(24, 15, [lamp(-65, 30, 55, '#ffffff', 40), lamp(-118, 22, 150, '#eaf2ff', 30), lamp(118, 22, 150, '#eaf2ff', 30)]) },
  { id: 'golden', label: '夕阳逆光', light: look(72, 85, [lamp(50, 15, 35, '#ffd2a0', 60), lamp(118, 22, 140, '#ffb45e', 30)], '#ffb066', 35) },
  { id: 'blue', label: '蓝色色片', light: look(48, 70, [lamp(30, 30, 45, '#dfe9ff', 60), lamp(-118, 22, 130, '#4da3ff', 30), lamp(118, 22, 130, '#4da3ff', 30)], '#3f86ff', 75) },
  { id: 'neon', label: '霓虹双色', light: look(38, 45, [lamp(-60, 10, 55, '#ff5fb0', 50), lamp(118, 22, 160, '#35d6ff', 30)], '#7a4dff', 55) },
  { id: 'red', label: '红色舞台', light: look(38, 40, [lamp(0, 45, 55, '#fff0e2', 35), lamp(-118, 22, 130, '#ff4b3a', 30), lamp(118, 22, 130, '#ff4b3a', 30)], '#c0231c', 60) },
  { id: 'snow', label: '清冷雪光', light: look(72, 100, [lamp(-20, 50, 45, '#eaf4ff', 95), lamp(-118, 22, 70, '#d5eaff', 30)], '#a9cdff', 30) },
  { id: 'candle', label: '暖色灯火', light: look(45, 55, [lamp(45, -5, 65, '#ffbe7a', 60), lamp(-118, 22, 60, '#ffcf96', 30)], '#ff9d4d', 40) },
]

/** A light setup from the library as lamps. */
export function fromReading(light: LightReading): StudioLight {
  const { fill } = beams(light)
  const place = light.backdrop === 'dark' ? 25 : light.backdrop === 'bright' ? 105 : 80
  const main = lamp(light.even ? 0 : Math.round(light.side), Math.round(light.height), light.even ? 45 : 80, '#ffffff', light.hard ? 15 : 75)
  const behind = (light.back === 'both' ? [-118, 118] : light.back === 'left' ? [-118] : light.back === 'right' ? [118] : []).map((side) => lamp(side, 22, 110, '#ffffff', 30))
  return look(Math.round(Math.min(90, 25 + fill * 90)), place, [main, ...behind])
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255))
const STEPS = 4096
/** Bright parts run into white softly instead of being cut off. */
const BYTES = Uint8ClampedArray.from({ length: STEPS * 4 }, (_, i) => { const x = i / STEPS, v = x < 0.75 ? x : 0.75 + 0.25 * (1 - Math.exp(-(x - 0.75) / 0.25)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) })
const toByte = (v: number) => BYTES[Math.min(STEPS * 4 - 1, Math.max(0, Math.round(v * STEPS)))]
export const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Vec3
/** As bright as white light, so another color does not make the photo darker. */
const lampColor = (hex: string): Vec3 => { const c = rgb(hex).map((v) => LINEAR[v]), y = 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2]; const gain = 1 / Math.max(0.18, y ** 0.6); return c.map((v) => v * gain) as Vec3 }
const direction = (side: number, height: number): Vec3 => { const [a, h] = [(side * Math.PI) / 180, (height * Math.PI) / 180]; return [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)] }

/** Further around than this, a lamp only reaches the outline of the person. */
const EDGE = 118
/** The lamps reach the wall behind the person much weaker. */
const ON_PLACE = 0.18

/** A lamp straight behind the person shines around both of their sides. */
function rays({ side, height }: Lamp): { to: Vec3; share: number }[] {
  const around = ((side + 540) % 360) - 180, sign = around < 0 ? -1 : 1
  if (Math.abs(around) <= EDGE) return [{ to: direction(around, height), share: 1 }]
  const other = ((Math.abs(around) - EDGE) / (180 - EDGE)) * 0.4
  return [{ to: direction(sign * EDGE, height), share: 1 - other * 0.5 }, { to: direction(-sign * EDGE, height), share: other * 2 }]
}

/** `normals` as OpenGL colors; gray is nothing, such as sky. Without `person` everything counts as the person. */
export function relight(photo: Pixels, normals: Pixels, person: Mask | null, light: StudioLight): Pixels {
  const { width: nw, height: nh, data: nd } = normals, { width, height } = photo
  const count = width * height
  /** Light from the front and along the outline, for each color. */
  const front = new Float32Array(count * 3), outline = new Float32Array(count * 3)
  const facing = new Float32Array(nw * nh * 3)
  for (let i = 0; i < nw * nh; i++) {
    const n = [nd[i * 4] / 127.5 - 1, nd[i * 4 + 1] / 127.5 - 1, nd[i * 4 + 2] / 127.5 - 1], size = Math.hypot(n[0], n[1], n[2])
    if (size >= 0.3) for (let k = 0; k < 3; k++) facing[i * 3 + k] = n[k] / size
  }
  for (const item of light.lamps) {
    if (!item.power) continue
    const wrap = item.soft / 160, color = lampColor(item.color)
    const lit = new Float32Array(nw * nh), edge = new Float32Array(nw * nh)
    let [anyFront, anyEdge] = [false, false]
    for (const { to, share } of rays(item)) {
      // Between the side and the back, one kind of light turns into the other.
      const behind = Math.min(1, Math.max(0, -to[2] / 0.35))
      if (behind < 1) anyFront = true
      if (behind > 0) anyEdge = true
      for (let i = 0; i < lit.length; i++) {
        const [x, y, z] = [facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]]
        if (!x && !y && !z) continue
        const cos = x * to[0] + y * to[1] + z * to[2]
        if (behind < 1) lit[i] += Math.max(0, (cos + wrap) / (1 + wrap)) * share * (1 - behind)
        if (behind > 0 && cos > 0) edge[i] += cos ** 1.6 * share * behind
      }
    }
    const add = (map: Float32Array, soft: number, gain: number, to: Float32Array) => {
      // The surfaces have less detail than the photo; soft light hides their steps.
      const { data } = resizeMask(blurMask({ data: map, width: nw, height: nh }, soft), width, height)
      const [r, g, b] = color.map((v) => v * gain * (item.power / 100))
      for (let i = 0; i < count; i++) { const v = data[i]; if (v) { to[i * 3] += v * r; to[i * 3 + 1] += v * g; to[i * 3 + 2] += v * b } }
    }
    if (anyFront) add(lit, 1 + item.soft / 50, 1.25, front)
    if (anyEdge) add(edge, 1 + item.soft / 60, 1.1, outline)
  }
  const cover = person ? resizeMask(person, width, height).data : null
  const tint = lampColor(light.placeColor), [own, place, filter] = [light.person / 100, light.place / 100, light.placeTint / 100]
  const data = new Uint8ClampedArray(photo.data.length)
  for (let i = 0; i < count; i++) {
    const c = cover ? cover[i] : 1
    const r = LINEAR[photo.data[i * 4]], g = LINEAR[photo.data[i * 4 + 1]], b = LINEAR[photo.data[i * 4 + 2]]
    const y = 0.21 * r + 0.72 * g + 0.07 * b
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? r : k === 1 ? g : b
      const near = c ? v * (own + front[i * 3 + k]) + outline[i * 3 + k] * (0.06 + v * 0.9 + y * 0.5) : 0
      const back = c < 1 ? (v + ((v * 0.45 + y * 0.55) * tint[k] - v) * filter) * place + v * ON_PLACE * front[i * 3 + k] : 0
      data[i * 4 + k] = toByte(near * c + back * (1 - c))
    }
    data[i * 4 + 3] = 255
  }
  return { data, width, height }
}
