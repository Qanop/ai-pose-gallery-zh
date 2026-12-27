// Where every lamp, board and the camera of a light stand, in meters around the person. The written settings
// (lightPlan) and the 3D set take their numbers from here.
import { DAYLIGHT, type Gear, isBounced, type LightReading, mainSide } from '@/lib/lightSetup'

/** x is the right edge of the picture, y up from the floor, z from the person to the camera. */
export type Vec = [number, number, number]
export type Shot = 'half' | 'full'
export type GearKind = 'softbox' | 'head' | 'window' | 'sun' | 'flash' | 'ring' | 'reflector' | 'flag' | 'camera'

export interface StageItem {
  id: string
  role: 'main' | 'fill' | 'rim' | 'background' | 'camera'
  kind: GearKind
  at: Vec
  aim: Vec
  /** The stand is beside the lamp and an arm holds it, so it is not in front of the camera. */
  boom?: boolean
}
export interface Stage { items: StageItem[]; wall: number; shot: Shot }

/** The eyes of a standing person of 1.70 m. */
export const EYES = 1.58
const FACE: Vec = [0, EYES, 0]
export const CAMERA: Record<Shot, { away: number; height: number; aim: number }> = { half: { away: 2, height: EYES, aim: 1.35 }, full: { away: 4, height: 1, aim: 0.88 } }

const tenth = (value: number) => Math.round(value * 10) / 10
const rad = (deg: number) => (deg * Math.PI) / 180

export const onCamera = ({ source }: LightReading) => source === 'flash' || source === 'ring'
export const mainDistance = (light: LightReading) => (isBounced(light) ? 2.5 : light.hard ? 3 : 1.5)
/** Light that comes `deg` from above starts this much higher than the eyes. */
export const rise = (deg: number, meters: number) => (Math.abs(deg) < 13 ? 0 : tenth(Math.tan(rad(Math.max(-60, Math.min(60, deg)))) * meters))
export const mainHeight = (light: LightReading) => (isBounced(light) ? 35 : light.even && !onCamera(light) ? 15 : light.height)
/** Deep shadow needs something black there, not a reflector. */
export const noFill = (light: LightReading) => !light.even && !isBounced(light) && light.stops >= 3.2
export function fillSide(light: LightReading): number {
  const side = mainSide(light)
  if (isBounced(light)) return Math.sign(light.side || -1) * 40
  return (side > 0 ? -1 : 1) * (Math.abs(side) < 60 ? 60 : 90)
}
/** Main light from the front: the board lies below the face. */
export const fillBelow = (light: LightReading) => !isBounced(light) && Math.abs(mainSide(light)) < 20
export const RIM_SIDE = 145
export const rimSides = (light: LightReading) => (isBounced(light) || light.back === 'none' ? [] : light.back === 'both' ? [-RIM_SIDE, RIM_SIDE] : [light.back === 'right' ? RIM_SIDE : -RIM_SIDE])

/** From above, 0 is the camera and 90 the right edge of the picture. */
export const around = (side: number, away: number, height: number): Vec => [Math.sin(rad(side)) * away, height, Math.cos(rad(side)) * away]

export function lightScene(light: LightReading, gear: Gear, shot: Shot = 'half'): Stage {
  const bounced = isBounced(light)
  const day = gear === 'window' && DAYLIGHT.includes(light.source)
  const items: StageItem[] = []
  const add = (id: string, role: StageItem['role'], kind: GearKind, at: Vec, aim: Vec = FACE, boom = false) => items.push({ id, role, kind, at: [at[0], Math.max(0.2, at[1]), at[2]], aim, ...(boom && { boom }) })

  const camera = CAMERA[shot]
  add('camera', 'camera', 'camera', [0, camera.height, camera.away], [0, camera.aim, 0])

  const away = mainDistance(light), up = EYES + rise(mainHeight(light), away)
  const lamp: GearKind = light.hard ? 'head' : 'softbox'
  if (onCamera(light)) add('main', 'main', light.source === 'ring' ? 'ring' : 'flash', [0, camera.height + (light.source === 'ring' ? 0 : 0.2), camera.away])
  else if (light.even && !day) for (const side of [-45, 45]) add(side < 0 ? 'main-left' : 'main-right', 'main', lamp, around(side, away, up))
  else {
    const side = mainSide(light)
    add('main', 'main', day ? (light.hard ? 'sun' : 'window') : lamp, around(side, away, up), FACE, !day && Math.abs(side) < 25 && up > EYES + 0.3)
  }

  if (!light.even || bounced) {
    const kind = noFill(light) ? 'flag' : 'reflector'
    if (bounced) add('fill', 'fill', kind, around(fillSide(light), 1, 0.9))
    else if (fillBelow(light)) add('fill', 'fill', kind, [0, 1.05, 0.45])
    else add('fill', 'fill', kind, around(fillSide(light), noFill(light) ? 0.5 : 1.5, EYES))
  }
  for (const side of rimSides(light)) add(side < 0 ? 'rim-left' : 'rim-right', 'rim', 'head', around(side, 1.5, 2))

  const behind = Math.max(0, ...items.map(({ at }) => -at[2]))
  const usual = light.backdrop === 'dark' ? 2.5 : light.backdrop === 'bright' ? 1.5 : 1.3
  // Whatever stands behind the person needs room in front of the wall. A window is a part of it.
  const wall = tenth(Math.max(usual, behind && behind + (day ? 0.1 : 0.5)))
  if (light.backdrop === 'bright' && !bounced) add('background', 'background', 'head', [mainSide(light) > 0 ? -1.3 : 1.3, 0.5, 0.5 - wall], [0, 1.5, -wall])
  return { items, wall, shot }
}

export interface Measures {
  /** As on the plan: 0 is the camera, 90 the right edge of the picture. */
  side: number
  /** Meters above the floor. */
  height: number
  /** Meters on the floor to the person. */
  away: number
  /** Degrees it is turned down, or up when negative. */
  tilt: number
}

export function measure({ at, aim }: StageItem): Measures {
  const flat = Math.hypot(aim[0] - at[0], aim[2] - at[2])
  const round = (value: number, step: number) => Math.round(value / step) * step || 0
  return {
    side: round((Math.atan2(at[0], at[2]) * 180) / Math.PI, 5),
    height: tenth(at[1]), away: tenth(Math.hypot(at[0], at[2])),
    tilt: round((Math.atan2(at[1] - aim[1], flat) * 180) / Math.PI, 5),
  }
}
