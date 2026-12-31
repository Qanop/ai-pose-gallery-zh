// The clay model in the light of a setup, as the camera sees it. Calculated, so only the light differs between two pictures.
import { lightScene } from '@/lib/lightScene'
import { DAYLIGHT, type LightReading } from '@/lib/lightSetup'
import { closeUp, paintStage, throughCamera } from '@/lib/stageView'

export type ModelShot = 'close' | 'full'
const SIZE: Record<ModelShot, [number, number]> = { close: [440, 440], full: [440, 550] }

const drawn = new Map<string, string>()
export const pictureKey = (light: LightReading, shot: ModelShot) => [shot, light.source, light.hard, light.even, light.side, light.height, light.stops, light.back, light.backdrop].join('|')
export const drawnPicture = (light: LightReading, shot: ModelShot) => drawn.get(pictureKey(light, shot))

function draw(light: LightReading, shot: ModelShot): string {
  const [width, height] = SIZE[shot]
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const stage = lightScene(light, DAYLIGHT.includes(light.source) ? 'window' : 'lamp', shot === 'full' ? 'full' : 'half')
  paintStage(canvas.getContext('2d')!, { stage, stops: light.stops, backdrop: light.backdrop, photo: true, eye: shot === 'close' ? closeUp(width, height) : throughCamera(stage, width, height), labels: [], texts: { side: '', height: '', away: '', tilt: '' }, font: 'sans-serif' })
  return canvas.toDataURL('image/webp', 0.9)
}

/** One after the other with a breath in between, so a page full of lights stays responsive. */
let line: Promise<unknown> = Promise.resolve()
export function lightPicture(light: LightReading, shot: ModelShot): Promise<string> {
  const next = line.then(() => new Promise((resolve) => { setTimeout(resolve) })).then(() => {
    const key = pictureKey(light, shot)
    if (!drawn.has(key)) {
      // Sliders make many in a row; the oldest are the least likely to come back.
      if (drawn.size > 120) drawn.delete(drawn.keys().next().value!)
      drawn.set(key, draw(light, shot))
    }
    return drawn.get(key)!
  })
  line = next.catch(() => {})
  return next
}
