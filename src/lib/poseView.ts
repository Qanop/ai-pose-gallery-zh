// Another camera for a pose of a group. The pose is known as a 3D body, so the camera really moves around it and the
// person keeps the pose; only the picture that the image model traces changes.
import { type BodyCamera, type BodyReading, orbit, type Vec3 } from '@/lib/bodyCamera'
import type { PoseItem } from '@/types/gallery'

export interface PoseView {
  /** Degrees around the person; a positive number moves the camera to the right. */
  turn: number
  /** Degrees up; the camera keeps looking at the person. */
  rise: number
  /** The figure from there, small, for the lists. */
  url?: string
}
export const SAME_VIEW: PoseView = { turn: 0, rise: 0 }
export const MOST_POSE_TURN = 90

type Viewed = Pick<PoseItem, 'id' | 'view'>
/** Only one person can be read from a pose picture. */
export const canTurnPose = ({ id }: Pick<PoseItem, 'id'>) => !id.startsWith('pair')
export const isTurned = (pose: Viewed): pose is Viewed & { view: PoseView } => Boolean(pose.view && (pose.view.turn || pose.view.rise)) && canTurnPose(pose)

/** A camera cannot be lower than this above the floor. */
const LOWEST = 0.08
const STEEPEST = 85
const deg = (radians: number) => (radians * 180) / Math.PI

/** The camera of the pose picture, moved. High and low views come closer, or they would hardly look steep. */
export function bodyView({ min, max, tilt }: BodyReading, { turn, rise }: PoseView): BodyCamera {
  const center = min.map((v, i) => (v + max[i]) / 2) as Vec3
  const wanted = Math.min(STEEPEST, tilt + rise)
  const distance = 4 - 1.5 * Math.min(1, Math.abs(wanted) / 32)
  const lowest = deg(Math.asin(Math.max(-1, Math.min(0, (min[1] + LOWEST - center[1]) / distance))))
  const size = Math.hypot(...max.map((v, i) => v - min[i]))
  return orbit(center, turn, Math.max(wanted, lowest), distance, Math.min(100, 2 * deg(Math.atan((size * 0.62) / distance))))
}

/** How high the poses of the library are seen from. */
const HEIGHT: Record<string, number> = { 俯视: 32, 仰视: -20 }

/** What the prompt says about the camera. It never says "camera", which would put one in the picture. */
export function turnedWords(angle: string, { turn, rise }: PoseView, family: 'flux' | 'default', fromSide = false): string {
  const height = (HEIGHT[angle] ?? 0) + rise, side = Math.abs(turn), flux = family === 'flux'
  // How far a side view was turned already is not known, so nothing is said about it.
  const known = !fromSide && ['', '正面', '俯视', '仰视'].includes(angle)
  return [
    !known ? '' : side >= 65 ? (flux ? 'side view' : '侧面') : side >= 20 ? (flux ? 'three-quarter view' : '斜侧面') : angle === '正面' && !rise ? (flux ? 'front view' : '正面') : '',
    height >= 50 ? (flux ? 'seen from high above' : '从高处向下俯拍') : height >= 12 ? (flux ? 'seen from above' : '从上方俯拍') : height <= -10 ? (flux ? 'low view, seen from below' : '低角度仰拍') : '',
  ].filter(Boolean).join(flux ? ', ' : '，')
}

/** For the lists: "↔ +25° ↕ -10°" */
export const viewLabel = ({ turn, rise }: PoseView) => [turn && `↔ ${turn > 0 ? '+' : ''}${turn}°`, rise && `↕ ${rise > 0 ? '+' : ''}${rise}°`].filter(Boolean).join(' ')

/** Which end of a lying or folded body is where. `right` and `near` are meters from the feet to the head. */
export function endWords(right: number, near: number): string {
  if (Math.max(Math.abs(right), Math.abs(near)) < 0.25) return ''
  if (Math.abs(right) >= 0.6 * Math.abs(near)) return `The head is on the ${right > 0 ? 'right' : 'left'} side of the picture, the feet are on the ${right > 0 ? 'left' : 'right'} side`
  return near > 0 ? 'The head is close to the viewer, the feet are far away' : 'The feet are close to the viewer, the head is far away behind the body'
}

/** The model gets a portrait and wants to show it: it put the head in front of a body that hides it. */
export const HEAD_HIDDEN = 'The head and the face are completely hidden behind the body and are not in the picture'
