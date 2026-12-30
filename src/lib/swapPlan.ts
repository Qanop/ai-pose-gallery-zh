// What the image model is asked for when a person gets another place. The person is put back from the photo afterwards,
// so the words only have to keep them where they are.
import type { Pixels } from '@/lib/roomCamera'
import type { Mask, Screen } from '@/lib/swapPicture'

/** Moves the camera of the new place away from the calculated one. Meters and degrees. */
export interface Adjust { height: number; tilt: number; turn: number; distance: number; side: number }
export const NO_ADJUST: Adjust = { height: 0, tilt: 0, turn: 0, distance: 0, side: 0 }

export type SwapPlan =
  /** A picture of a place, seen by the camera of the photo. */
  | { from: 'scene'; scene: { id: string; name: string }; words: string; adjust: Adjust }
  /** A place that exists only in words. */
  | { from: 'words'; words: string }
  /** The place of the photo with other weather, season, light or order. */
  | { from: 'same'; words: string }

export interface PlaceWords { id: string; label: string; words: string }

export const PLACE_IDEAS: PlaceWords[] = [
  { id: 'christmas', label: '圣诞客厅', words: 'a clean, bright and elegant living room at Christmas, a decorated tree with warm lights, a large window with snow outside' },
  { id: 'cabin', label: '雪中木屋', words: 'a tidy wooden cabin with a burning fireplace and warm lamps, a large window with a snowy forest outside' },
  { id: 'snow', label: '雪后森林', words: 'a forest covered in fresh white snow on a clear winter day with soft sunshine' },
  { id: 'beach', label: '晴朗海滩', words: 'a wide clean sandy beach on a perfect summer day, clear deep blue sky with sunshine, bright turquoise sea' },
  { id: 'meadow', label: '金色草地', words: 'a meadow with tall grass and wild flowers at golden hour, low warm sun behind trees' },
  { id: 'autumn', label: '秋日公园', words: 'a park in autumn with yellow and red trees, leaves on the path, soft afternoon sun' },
  { id: 'cafe', label: '温馨咖啡馆', words: 'a cozy café with wooden tables, plants, warm lamps and a large window to a quiet street' },
  { id: 'loft', label: '明亮公寓', words: 'a bright tidy apartment with white walls, light wooden floor, plants and daylight from large windows' },
  { id: 'city', label: '城市夜景', words: 'a street in a modern city in the evening, colorful lights softly out of focus, a slightly wet shiny pavement' },
  { id: 'studio', label: '纯净影棚', words: 'a photo studio with a seamless light gray paper backdrop that runs onto the floor, large soft light' },
]

export const PLACE_CHANGES: PlaceWords[] = [
  { id: 'sunny', label: '阳光晴天', words: 'a perfect dry sunny day with a clear blue sky, bright and fresh in color' },
  // Plain "snow outdoors" lets it lie on the floor of a room.
  { id: 'window', label: '窗外雪景', words: 'a warm, dry and clean room whose windows show a snowy winter garden behind the glass' },
  { id: 'snow', label: '户外雪景', words: 'an outdoor winter landscape covered in fresh white snow' },
  { id: 'christmas', label: '圣诞装饰', words: 'decorated for Christmas with garlands, warm fairy lights and a decorated tree' },
  { id: 'tidy', label: '干净整洁', words: 'perfectly clean and tidy, in good condition, without clutter' },
  { id: 'golden', label: '金色夕阳', words: 'golden hour with low warm sunlight' },
  { id: 'evening', label: '温馨夜晚', words: 'evening with warm lamps switched on' },
  { id: 'green', label: '绿意花草', words: 'full of fresh green plants and flowers' },
  { id: 'empty', label: '没有路人', words: 'without any other people' },
]

/** Several changes and own words as one sentence. */
export const joinWords = (picked: string[], own: string) =>
  [...PLACE_CHANGES.filter(({ id }) => picked.includes(id)).map(({ words }) => words), own.trim().replace(/[.。\s]+$/, '')].filter(Boolean).join(', ')

const KEEP = 'The person stays exactly the same: same pose, position, size, face, hair, clothes and shoes, cut off by the same edges of the picture.'
const SHADOW = 'The light of the place falls on the person, with a natural soft shadow where the body touches the ground.'

const SCREENS: Record<Screen, string> = { green: 'pure green (#00FF00)', magenta: 'pure magenta (#FF00FF)' }
/** The copy that shows where the person is. */
export const screenPrompt = (screen: Screen) => `Replace the background of image 1 with one plain flat ${SCREENS[screen]} without any shadow, floor or object.
The person stays exactly the same: same pose, position, size, face, hair, clothes and shoes, same camera and framing.`

/** What the image model gets to see behind the person: the place itself, plain gray, or the photo as it is. */
export type SwapStart = 'place' | 'soft' | 'gray' | 'photo'

export function swapPrompt(plan: SwapPlan, start: SwapStart): string {
  const words = plan.words.trim()
  if (start === 'photo') {
    const place = plan.from === 'same' ? `The place around the person in image 1 stays the same place with the same layout, horizon and camera, but now: ${words}.` : `Replace the background of image 1: ${words}.`
    return `${place}\n${KEEP}\n${SHADOW}\nOne realistic photo. No text.`
  }
  if (start === 'gray') return `Image 1 is a person in front of an empty gray studio wall. Replace all of the gray with a new place: ${words}.
The place is seen from the camera that took image 1: the horizon, the floor and the perspective fit the person.
${KEEP}\n${SHADOW}\nOne realistic photo. No text.`
  if (start === 'soft') return `Image 1 is a photo of a person in a place that is out of focus. Show the same place sharp and in detail, but now: ${words}.
The place keeps its layout, horizon and camera.\n${KEEP}\n${SHADOW}\nOne realistic photo. No text.`
  // Asked to repair the smeared parts, the model often leaves them. Asked to draw everything new, it keeps the place too.
  return `Image 1 is a photo of a person in front of a damaged, blurry photo of a place. Draw the place behind the person completely new, sharp and in detail: the same place with the same walls, floor, furniture${words ? ' and camera' : ', lamps, colors and camera'}, every object complete with clean outlines, nothing smeared.${words ? `\nBut now the place is ${words}.` : ''}
${KEEP}\n${SHADOW}\nOne realistic photo. No text.`
}

/** The photo ends within the person, as in a portrait. */
export function isCropped({ data, width, height }: Mask): boolean {
  let covered = 0
  for (let x = 0; x < width; x++) if (data[(height - 1) * width + x] > 0.5) covered++
  return covered > width * 0.03
}

/** What to start from, one try after another. The model moves a cropped person when there is only gray around them. */
export function swapStarts(plan: SwapPlan, cropped: boolean): SwapStart[] {
  if (plan.from === 'scene') return ['place', 'place']
  if (plan.from === 'same') return ['soft', 'photo', 'soft']
  return cropped ? ['photo', 'gray', 'photo'] : ['gray', 'photo', 'gray']
}

/** Below this the drawn person does not lie under the one of the photo. */
export const SAME_PERSON = 0.6

/** A place without measurements: as large as the photo, moved and enlarged by hand. */
export function coverPlace(place: Pixels, width: number, height: number, { distance, side, height: lift }: Adjust): Pixels {
  const zoom = Math.max(width / place.width, height / place.height) * Math.min(3, Math.max(1, 1 + distance * 0.4))
  const free = [place.width - width / zoom, place.height - height / zoom]
  const left = Math.min(free[0], Math.max(0, free[0] * (0.5 + side / 3))), top = Math.min(free[1], Math.max(0, free[1] * (0.5 - lift / 2)))
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const fx = Math.min(place.width - 1, left + x / zoom), fy = Math.min(place.height - 1, top + y / zoom)
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(place.width - 1, x0 + 1), y1 = Math.min(place.height - 1, y0 + 1)
    const [wx, wy] = [fx - x0, fy - y0]
    for (let k = 0; k < 3; k++) {
      const at = (px: number, py: number) => place.data[(py * place.width + px) * 4 + k]
      data[(y * width + x) * 4 + k] = (at(x0, y0) * (1 - wx) + at(x1, y0) * wx) * (1 - wy) + (at(x0, y1) * (1 - wx) + at(x1, y1) * wx) * wy
    }
    data[(y * width + x) * 4 + 3] = 255
  }
  return { data, width, height }
}
