// Special effects without an image model: at once, in full size, and movable with sliders. With the outline of the person,
// snow falls behind and in front of them, and haze only lies behind.

export type EffectId = 'aura' | 'glow' | 'haze' | 'rays' | 'bokeh' | 'snow' | 'petals' | 'sparks' | 'leak' | 'blur' | 'dim' | 'vignette' | 'grain'
export interface Effect { id: EffectId; amount: number; size: number; color: string; seed: number }

interface Kind { label: string; amount: number; size: number; color?: string; /** The size slider means something. */ sized: boolean; random: boolean }
export const EFFECTS: Record<EffectId, Kind> = {
  aura: { label: '人物光环', amount: 55, size: 40, color: '#6fc3ff', sized: true, random: false },
  glow: { label: '柔光', amount: 40, size: 40, sized: true, random: false },
  haze: { label: '雾气', amount: 45, size: 50, color: '#dfe8f5', sized: true, random: true },
  rays: { label: '光束', amount: 45, size: 50, color: '#ffe2b0', sized: true, random: true },
  bokeh: { label: '光斑', amount: 50, size: 40, color: '#ffcf80', sized: true, random: true },
  snow: { label: '飘雪', amount: 55, size: 40, color: '#ffffff', sized: true, random: true },
  petals: { label: '花瓣', amount: 45, size: 45, color: '#e8506a', sized: true, random: true },
  sparks: { label: '魔法微光', amount: 55, size: 35, color: '#9fdcff', sized: true, random: true },
  leak: { label: '漏光', amount: 35, size: 50, color: '#ff8a4c', sized: false, random: true },
  blur: { label: '背景虚化', amount: 40, size: 50, sized: false, random: false },
  dim: { label: '压暗背景', amount: 45, size: 50, sized: false, random: false },
  vignette: { label: '暗角', amount: 40, size: 50, sized: false, random: false },
  grain: { label: '胶片颗粒', amount: 30, size: 50, sized: false, random: true },
}
export const newEffect = (id: EffectId): Effect => ({ id, amount: EFFECTS[id].amount, size: EFFECTS[id].size, color: EFFECTS[id].color ?? '#ffffff', seed: 1 })

export interface EffectLook { id: string; label: string; effects: Effect[] }
const look = (id: string, label: string, ...list: (Partial<Effect> & { id: EffectId })[]): EffectLook => ({ id, label, effects: list.map((effect) => ({ ...newEffect(effect.id), ...effect })) })
export const EFFECT_LOOKS: EffectLook[] = [
  look('winter', '冬日飘雪', { id: 'snow' }, { id: 'haze', amount: 30, color: '#dcebff' }, { id: 'glow', amount: 25 }),
  look('magic', '魔法光环', { id: 'dim', amount: 65 }, { id: 'aura' }, { id: 'sparks' }, { id: 'glow', amount: 25 }, { id: 'vignette', amount: 40 }),
  look('rose', '玫瑰花瓣', { id: 'dim', amount: 40 }, { id: 'petals' }, { id: 'vignette', amount: 45 }, { id: 'glow', amount: 20 }),
  look('christmas', '圣诞灯光', { id: 'dim', amount: 45 }, { id: 'bokeh', amount: 70 }, { id: 'glow', amount: 30 }, { id: 'snow', amount: 20, size: 25 }),
  look('sunset', '夕阳光束', { id: 'rays' }, { id: 'haze', amount: 30, color: '#ffd9a8' }, { id: 'leak', amount: 25 }),
  look('film', '胶片', { id: 'grain' }, { id: 'vignette', amount: 35 }, { id: 'leak', amount: 20 }, { id: 'glow', amount: 20 }),
]

/** The same numbers for the same seed, so the preview and the finished picture are alike. */
export function random(seed: number) {
  let a = (seed * 2654435761) >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let v = Math.imul(a ^ (a >>> 15), 1 | a); v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v; return ((v ^ (v >>> 14)) >>> 0) / 2 ** 32 }
}

/** Places and sizes as shares of the picture. `near` from 0, far behind the person, to 1, right before the lens. */
export interface Bit { x: number; y: number; size: number; near: number; turn: number; flat: number; alpha: number }
export function scatter({ id, amount, size, seed }: Effect): Bit[] {
  const next = random(seed * 31 + id.length * 7 + id.charCodeAt(0))
  const many = { snow: 420, petals: 70, sparks: 260, bokeh: 60 }[id as string] ?? 0
  const base = { snow: 0.0035, petals: 0.016, sparks: 0.0028, bokeh: 0.028 }[id as string] ?? 0
  return Array.from({ length: Math.round((many * amount) / 100) }, () => {
    // Few are close to the lens, and those are large.
    const near = next() ** 1.8
    return { x: next() * 1.1 - 0.05, y: next() * 1.1 - 0.05, near, size: base * (0.4 + size / 50) * (0.5 + near * 2.4) * (0.7 + next() * 0.6), turn: next() * Math.PI * 2, flat: 0.35 + next() * 0.6, alpha: 0.45 + next() * 0.55 }
  }).sort((a, b) => a.near - b.near)
}
/** From here on a bit is in front of the person. */
export const IN_FRONT = 0.45

const make = (width: number, height: number) => { const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(height)); return canvas }
const pen = (canvas: HTMLCanvasElement) => { const context = canvas.getContext('2d')!; context.imageSmoothingQuality = 'high'; return context }

/** Blurred by making it small and large again; works in every browser. */
export function soften(source: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  let now = source
  const times = Math.max(1, radius / 1.6)
  const [w, h] = [Math.max(2, source.width / times), Math.max(2, source.height / times)]
  while (now.width / 2 > w) { const half = make(now.width / 2, now.height / 2); pen(half).drawImage(now, 0, 0, half.width, half.height); now = half }
  const small = make(w, h)
  pen(small).drawImage(now, 0, 0, small.width, small.height)
  now = small
  while (now.width * 2 < source.width) { const twice = make(now.width * 2, now.height * 2); const p = pen(twice); p.drawImage(now, 0, 0, twice.width, twice.height); p.globalAlpha = 0.5; p.drawImage(now, -1, -1, twice.width + 2, twice.height + 2); now = twice }
  const out = make(source.width, source.height)
  pen(out).drawImage(now, 0, 0, out.width, out.height)
  return out
}

/** Nothing falls on a face. The head is taken as the upper part of the outline. */
function awayFromHead(person: HTMLCanvasElement): (bit: Bit) => boolean {
  const small = make(64, 64), p = small.getContext('2d', { willReadFrequently: true })!
  p.drawImage(person, 0, 0, 64, 64)
  const { data } = p.getImageData(0, 0, 64, 64)
  const inside = (x: number, y: number) => data[(Math.min(63, Math.max(0, Math.floor(y * 64))) * 64 + Math.min(63, Math.max(0, Math.floor(x * 64)))) * 4 + 3] > 40
  const rows = Array.from({ length: 64 }, (_, y) => y).filter((y) => Array.from({ length: 64 }, (_, x) => x).some((x) => inside(x / 64, y / 64)))
  if (!rows.length) return () => true
  const chin = (rows[0] + (rows[rows.length - 1] - rows[0]) * 0.32) / 64
  return ({ x, y, size }) => y - size > chin || ![0, -size, size].some((d) => inside(x + d, y) || inside(x, y + d))
}

/** `person` has the outline of the person as alpha. */
export function drawEffects(photo: HTMLCanvasElement, person: HTMLCanvasElement | null, effects: Effect[], placed: (bits: Bit[]) => Bit[] = (bits) => bits, onFace = false): HTMLCanvasElement {
  const { width, height } = photo, long = Math.max(width, height)
  const out = make(width, height), to = pen(out)
  const all = effects.filter((effect) => effect.amount > 0)
  const find = (id: EffectId) => all.find((effect) => effect.id === id)
  const own = make(width, height)
  if (person) { const p = pen(own); p.drawImage(photo, 0, 0); p.globalCompositeOperation = 'destination-in'; p.drawImage(person, 0, 0, width, height) }
  const veil = (alpha: number, mode: GlobalCompositeOperation, paint: () => void) => { to.save(); to.globalAlpha = Math.min(1, Math.max(0, alpha)); to.globalCompositeOperation = mode; paint(); to.restore() }

  to.drawImage(photo, 0, 0)
  const blur = find('blur')
  if (blur && person) {
    // The person is taken out first, or their colors would leak into the blurred place.
    const empty = make(width, height), p = pen(empty)
    p.drawImage(photo, 0, 0); p.globalCompositeOperation = 'destination-out'; p.drawImage(person, 0, 0, width, height)
    const soft = soften(empty, (long * blur.amount) / 100 * 0.02)
    to.clearRect(0, 0, width, height); to.drawImage(photo, 0, 0)
    for (let i = 0; i < 3; i++) to.drawImage(soft, 0, 0)
  }
  const dim = find('dim')
  if (dim && person) veil(dim.amount / 110, 'source-over', () => { to.fillStyle = '#05060c'; to.fillRect(0, 0, width, height) })
  const haze = find('haze')
  if (haze) veil(1, 'screen', () => {
    const next = random(haze.seed + 5)
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [next() * width, height * (1 - next() ** 1.4 * (0.3 + haze.size / 70)), long * (0.12 + next() * 0.24)]
      const g = to.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, alphaColor(haze.color, 0.0042 * haze.amount)); g.addColorStop(1, alphaColor(haze.color, 0))
      to.fillStyle = g; to.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
  })
  const rays = find('rays')
  if (rays) {
    const next = random(rays.seed + 9), beam = make(width, height), p = pen(beam), left = rays.seed % 2 === 1
    const from = [left ? -0.05 * width : 1.05 * width, -0.08 * height]
    for (let i = 0; i < 9; i++) {
      const angle = (left ? 1 : -1) * (0.25 + next() * 1.0), wide = (0.01 + next() * 0.035) * (0.5 + rays.size / 50), length = long * 1.7
      const at = (a: number) => [from[0] + Math.sin(a) * length, from[1] + Math.cos(a) * length] as const
      const g = p.createRadialGradient(from[0], from[1], 0, from[0], from[1], length)
      g.addColorStop(0, alphaColor(rays.color, 0.5)); g.addColorStop(1, alphaColor(rays.color, 0))
      p.fillStyle = g; p.beginPath(); p.moveTo(from[0], from[1]); p.lineTo(...at(angle - wide)); p.lineTo(...at(angle + wide)); p.fill()
    }
    const soft = soften(beam, long * 0.008)
    veil(rays.amount / 70, 'screen', () => to.drawImage(soft, 0, 0))
  }
  const aura = find('aura')
  if (aura && person) {
    const shape = make(width, height), p = pen(shape)
    p.drawImage(person, 0, 0, width, height); p.globalCompositeOperation = 'source-in'; p.fillStyle = aura.color; p.fillRect(0, 0, width, height)
    for (const [radius, power] of [[0.007, 0.35], [0.026, 0.7], [0.075, 1]]) { const soft = soften(shape, long * radius * (0.4 + aura.size / 60)); veil((aura.amount / 70) * power, 'screen', () => { to.drawImage(soft, 0, 0); if (aura.amount > 70) to.drawImage(soft, 0, 0) }) }
  }
  const bits = all.filter(({ id }) => id === 'snow' || id === 'petals' || id === 'sparks' || id === 'bokeh').map((effect) => ({ effect, list: placed(scatter(effect)) }))
  for (const { effect, list } of bits) drawBits(to, effect, person ? list.filter(({ near }) => near < IN_FRONT) : list, long, width, height)
  if (person && (blur || dim || haze || rays || aura || bits.length)) {
    to.drawImage(own, 0, 0)
    // A little of the light reaches the edge of the person.
    for (const effect of [aura, rays]) if (effect) veil(effect.amount / 900, 'screen', () => { to.fillStyle = effect.color; to.fillRect(0, 0, width, height) })
    const free = onFace ? () => true : awayFromHead(person)
    for (const { effect, list } of bits) drawBits(to, effect, list.filter((bit) => bit.near >= IN_FRONT && free(bit)), long, width, height)
  }
  const glow = find('glow')
  if (glow) {
    const bright = make(width / 2, height / 2), p = pen(bright)
    p.drawImage(out, 0, 0, bright.width, bright.height)
    // Twice multiplied with itself, only the bright parts are left.
    p.globalCompositeOperation = 'multiply'; p.drawImage(bright, 0, 0); p.drawImage(bright, 0, 0)
    const soft = soften(bright, (long / 2) * (0.006 + glow.size * 0.0005))
    veil(glow.amount / 85, 'screen', () => to.drawImage(soft, 0, 0, width, height))
  }
  const leak = find('leak')
  if (leak) veil(leak.amount / 75, 'screen', () => {
    const next = random(leak.seed + 3)
    for (let i = 0; i < 3; i++) {
      const side = next() > 0.5, x = side ? width * (0.92 + next() * 0.2) : width * (next() * 0.2 - 0.12), y = next() * height, r = long * (0.25 + next() * 0.3)
      const g = to.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, alphaColor(leak.color, 0.9)); g.addColorStop(0.5, alphaColor(leak.color, 0.3)); g.addColorStop(1, alphaColor(leak.color, 0))
      to.fillStyle = g; to.fillRect(0, 0, width, height)
    }
  })
  const vignette = find('vignette')
  if (vignette) veil(1, 'multiply', () => {
    const g = to.createRadialGradient(width / 2, height / 2, long * 0.22, width / 2, height / 2, Math.hypot(width, height) / 2)
    g.addColorStop(0, '#fff'); g.addColorStop(1, `rgb(${[0, 0, 0].fill(Math.round(255 - vignette.amount * 2.3)).join()})`)
    to.fillStyle = g; to.fillRect(0, 0, width, height)
  })
  const grain = find('grain')
  if (grain) {
    // As coarse in a small preview as in the finished picture.
    const scale = 1500 / long, tile = make(width * scale, height * scale), p = pen(tile), noise = p.createImageData(tile.width, tile.height), next = random(grain.seed)
    for (let i = 0; i < noise.data.length; i += 4) { noise.data.fill(128 + (next() + next() + next() - 1.5) * 95, i, i + 3); noise.data[i + 3] = 255 }
    p.putImageData(noise, 0, 0)
    veil(grain.amount / 140, 'overlay', () => to.drawImage(tile, 0, 0, width, height))
  }
  return out
}

const alphaColor = (hex: string, alpha: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join()},${alpha})`

/** One soft dot, stamped many times: much faster than a gradient for each. */
function dot(color: string, hard: number, ring = false): HTMLCanvasElement {
  const canvas = make(96, 96), p = pen(canvas), g = p.createRadialGradient(48, 48, 0, 48, 48, 48)
  if (ring) { g.addColorStop(0, alphaColor(color, 0.5)); g.addColorStop(0.82, alphaColor(color, 0.6)); g.addColorStop(0.92, alphaColor(color, 0.95)); g.addColorStop(1, alphaColor(color, 0)) }
  else { g.addColorStop(0, alphaColor(color, 1)); g.addColorStop(hard, alphaColor(color, 0.75)); g.addColorStop(1, alphaColor(color, 0)) }
  p.fillStyle = g; p.fillRect(0, 0, 96, 96)
  return canvas
}

function drawBits(to: CanvasRenderingContext2D, { id, color }: Effect, list: Bit[], long: number, width: number, height: number) {
  if (!list.length) return
  const stamps = id === 'petals' ? [0.5, 0.15].map((sharp) => petal(color, sharp)) : id === 'bokeh' ? [dot(color, 0.8, true)] : id === 'sparks' ? [dot('#ffffff', 0.16), dot(color, 0.12)] : [dot(color, 0.55), dot(color, 0.1)]
  to.save()
  if (id !== 'petals') to.globalCompositeOperation = 'screen'
  for (const { x, y, size, near, turn, flat, alpha } of list) {
    const r = size * long
    to.globalAlpha = id === 'bokeh' ? alpha * 0.55 : near > 0.75 && id !== 'sparks' ? alpha * 0.6 : alpha
    if (id === 'petals') { to.save(); to.translate(x * width, y * height); to.rotate(turn); to.scale(1, flat); const s = near > 0.7 ? 1 : 0; to.drawImage(stamps[s], -r, -r, 2 * r, 2 * r); to.restore(); continue }
    if (id === 'sparks') { to.drawImage(stamps[1], x * width - r * 4, y * height - r * 4, r * 8, r * 8); to.drawImage(stamps[0], x * width - r, y * height - r, 2 * r, 2 * r); continue }
    to.drawImage(stamps[id === 'snow' && near > 0.6 ? 1 : 0], x * width - r, y * height - r, 2 * r, 2 * r)
  }
  to.restore()
}

function petal(color: string, sharp: number): HTMLCanvasElement {
  const canvas = make(128, 128), p = pen(canvas), g = p.createLinearGradient(20, 20, 110, 110)
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, color); g.addColorStop(1, color)
  p.fillStyle = g; p.beginPath(); p.moveTo(64, 14); p.bezierCurveTo(118, 22, 112, 92, 66, 114); p.bezierCurveTo(20, 96, 12, 34, 64, 14); p.fill()
  p.globalCompositeOperation = 'source-atop'; p.strokeStyle = 'rgba(0,0,0,.14)'; p.lineWidth = 3; p.beginPath(); p.moveTo(64, 20); p.quadraticCurveTo(74, 64, 66, 110); p.stroke()
  return soften(canvas, 1 + (1 - sharp) * (sharp < 0.3 ? 11 : 2))
}

/** These fall as single pieces; everything else lies over the picture. */
const PIECES: readonly EffectId[] = ['snow', 'petals', 'sparks', 'bokeh']
const GRID = 96
const read = (canvas: HTMLCanvasElement) => {
  const small = make(GRID, GRID), p = small.getContext('2d', { willReadFrequently: true })!
  p.drawImage(canvas, 0, 0, GRID, GRID)
  const { data } = p.getImageData(0, 0, GRID, GRID)
  return Uint8Array.from({ length: GRID * GRID }, (_, i) => (data[i * 4 + 3] > 110 ? 1 : 0))
}

/** Pieces move into the painted cells. A small area gets fewer of them, but more than its share, or it would look empty. */
export function gather(bits: Bit[], cells: Uint8Array, grid: number, person: Uint8Array | null, seed: number): Bit[] {
  const inside = [...cells.keys()].filter((i) => cells[i]), next = random(seed + 17)
  if (!inside.length) return []
  return bits.slice(0, Math.ceil(bits.length * Math.sqrt(inside.length / cells.length))).map((bit) => {
    const cell = inside[Math.floor(next() * inside.length)]
    // Whoever paints on the person wants to see it there.
    return { ...bit, x: ((cell % grid) + next()) / grid, y: (Math.floor(cell / grid) + next()) / grid, near: person?.[cell] ? Math.max(bit.near, IN_FRONT) : bit.near }
  })
}

/** The effects only where `area` is painted, or everywhere else. */
export function drawEffectsIn(photo: HTMLCanvasElement, person: HTMLCanvasElement | null, effects: Effect[], area: HTMLCanvasElement, outside: boolean): HTMLCanvasElement {
  const { width, height } = photo, long = Math.max(width, height)
  const shape = make(width, height), s = pen(shape)
  s.drawImage(area, 0, 0, width, height)
  const veils = drawEffects(photo, person, effects.filter(({ id }) => !PIECES.includes(id))), v = pen(veils)
  v.globalCompositeOperation = outside ? 'destination-out' : 'destination-in'
  v.drawImage(soften(shape, long * 0.012), 0, 0)
  const base = make(width, height), b = pen(base)
  b.drawImage(photo, 0, 0); b.drawImage(veils, 0, 0)
  const pieces = effects.filter(({ id }) => PIECES.includes(id))
  if (!pieces.length) return base
  const cells = read(area), body = person && read(person)
  const free = ({ x, y }: Bit) => !cells[Math.min(GRID - 1, Math.max(0, Math.floor(y * GRID))) * GRID + Math.min(GRID - 1, Math.max(0, Math.floor(x * GRID)))]
  return drawEffects(base, person, pieces, (bits) => (outside ? bits.filter(free) : gather(bits, cells, GRID, body, pieces[0].seed)), !outside)
}
