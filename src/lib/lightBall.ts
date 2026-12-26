// A gray ball in the light of a setup, as photographers use it to check light on set. Calculated from the settings, so two
// setups differ here even where an image model draws them alike.
import type { LightReading } from '@/lib/lightSetup'
import { beams } from '@/lib/relight'
import type { Pixels } from '@/lib/roomCamera'

const WALL = { bright: 0.62, middle: 0.26, dark: 0.02 }
const RADIUS = 0.33
const GRAY = 0.5
const toByte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2))
const smooth = (from: number, to: number, v: number) => { const x = Math.min(1, Math.max(0, (v - from) / (to - from))); return x * x * (3 - 2 * x) }

export function lightBall(light: LightReading, size: number): Pixels {
  const data = new Uint8ClampedArray(size * size * 4)
  const { list, fill } = beams(light)
  const main = list[0]
  // Only a light with clear borders, and not from behind, throws the ball onto the wall.
  const shadow = light.hard && main.to[2] > 0.15
  const [dx, dy] = [-main.to[0] / Math.max(main.to[2], 0.5), main.to[1] / Math.max(main.to[2], 0.5)].map((v) => v * 0.16 + (v === 0 ? 0 : Math.sign(v) * 0.03))
  const wall = WALL[light.backdrop]
  // In a dark set the picture is exposed for the bright edges, so the front stays dark.
  const exposure = GRAY * (light.backdrop === 'dark' && light.back !== 'none' ? 0.35 : 1)
  const edge = 1.5 / size
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [u, v] = [(x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5]
    const away = Math.hypot(u, v)
    let color = wall * (shadow ? 1 - 0.75 * (1 - smooth(RADIUS - 0.01, RADIUS + 0.03, Math.hypot(u - dx, v - dy))) : 1)
    if (away < RADIUS + edge) {
      const [nx, ny] = [u / RADIUS, -v / RADIUS]
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
      const lit = list.reduce((sum, { to, power, wrap }) => sum + power * Math.max(0, (nx * to[0] + ny * to[1] + nz * to[2] + wrap) / (1 + wrap)), fill)
      const cover = 1 - smooth(RADIUS - edge, RADIUS + edge, away)
      color = color * (1 - cover) + exposure * lit * cover
    }
    const i = (y * size + x) * 4
    data[i] = data[i + 1] = data[i + 2] = toByte(color)
    data[i + 3] = 255
  }
  return { data, width: size, height: size }
}
