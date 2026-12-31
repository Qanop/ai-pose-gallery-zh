// The instructions of the photo editor. Every one says what stays, because the image model draws the whole part again.

const REST = 'Everything else stays exactly the same: same framing, people, faces, clothes, colors, light and sharpness.'
const FITS = 'The changed area fits its surroundings in light, perspective and texture.'
const DRESSED = 'People stay dressed.'
const END = 'One realistic photo. No text.'
const clean = (words: string) => words.trim().replace(/[.。\s]+$/, '')

export type FixKind = 'remove' | 'change' | 'repair' | 'back'

/** The brushed area is covered with this color, so nobody has to say what is there. */
export const COVER = [255, 0, 255] as const

export function fixPrompt(kind: Exclude<FixKind, 'back'>, words: string, brushed: boolean): string {
  const say = clean(words)
  if (kind === 'remove') return brushed
    ? `A part of image 1 is covered by a flat magenta shape. Remove the magenta and show what is behind it${say ? `: ${say}` : ': the surroundings continue there with the same material, lines, folds and texture'}. Add no new object.\n${REST} ${DRESSED}\nOne realistic photo without magenta. No text.`
    : `Remove this from image 1: ${say}. What is behind it continues naturally.\n${REST} ${DRESSED}\n${END}`
  if (kind === 'repair') return `Repair the ${brushed ? 'middle of image 1' : 'mistakes in image 1'}: ${say || 'everything that is broken, doubled, smeared or cut off becomes complete, natural and sharp'}.\n${REST} ${DRESSED} ${FITS}\n${END}`
  return `Change only this in image 1: ${say}.\n${REST} ${DRESSED} ${FITS}\n${END}`
}

export interface Idea { label: string; words: string; /** The effect alone, for a painted place. */ here?: string; /** Lies in front of the person at the lower edge. */ front?: boolean; /** A gentle effect, which is drawn before the person or, in these words, only behind them. */ behind?: string }

export const REPAIR_IDEAS: Idea[] = [
  { label: '手与手指', words: 'the hand is natural with five well formed fingers' },
  { label: '假发边缘', words: 'the wig has a natural hairline without visible lace or edge, the hair falls naturally' },
  { label: '碎发', words: 'the hair is neat without stray single hairs' },
  { label: '衣服褶皱', words: 'the fabric is ironed and smooth, without creases, with its seams and pattern unchanged' },
  { label: '皮肤瑕疵', words: 'the skin has no spots or blemishes and keeps its natural texture and pores' },
  { label: '边缘干净', words: 'the outline between the person and the background is clean, without a light or dark fringe' },
]

/** Gentle things in the air. "On the ground" or "at the feet" would make the model zoom out of a close-up until they fit. */
const NEAR = 'one or two close to the camera are large and softly blurred'
const AIR = 'float in the air in front of and around the person'
const KEEPS = 'The photo keeps its brightness and colors'
const SEASON_IDEAS: Idea[] = [
  { label: '春日花瓣', words: `a few pale pink cherry blossom petals drift through the air in front of and around the person, ${NEAR}`, behind: 'pale pink cherry blossom petals drift through the air behind the person, softly blurred', here: 'pale pink cherry blossom petals drifting in the air' },
  { label: '夏日微风', words: 'a bright airy summer day: soft warm sunlight on the person and the place, a few white dandelion seeds float in the air, and a few fresh green leaves close to the camera are softly blurred in the corners of the picture. The face is bright, and skin, hair and clothes keep their full colors', behind: 'a bright airy summer day: soft warm sunlight falls in from behind the person, and white dandelion seeds float in the air behind them. The face is bright, and skin, hair and clothes keep their full colors', here: 'white dandelion seeds floating in soft warm sunlight' },
  { label: '秋日落叶', words: `a few autumn leaves in red, orange and gold drift through the air in front of and around the person, ${NEAR}`, behind: 'autumn leaves in red, orange and gold drift through the air behind the person, softly blurred', here: 'falling autumn leaves in red, orange and gold' },
  { label: '冬日积雪', words: 'gentle snowfall with soft flakes in the air, and a little fresh white snow lies on top of the things in the place and lightly on the hair and shoulders', behind: 'gentle snowfall with soft flakes in the air behind the person, and a little fresh white snow lies on top of the things in the place', here: 'a soft layer of fresh white snow' },
]
const SOFT_IDEAS: Idea[] = [
  { label: '红绸飘带', words: 'one long flowing ribbon of thin translucent red silk fabric floats in the air close to the camera, softly blurred, and sweeps along the lower edge and up one side of the picture', behind: 'one long flowing ribbon of thin translucent red silk fabric flies through the air behind the person in a wide curve and shows on both sides', here: 'a flowing ribbon of thin translucent red silk fabric' },
  { label: '白色薄纱', words: 'one narrow veil of very thin see-through white tulle floats in the air close to the camera, softly blurred, and curves along the lower edge and up one side of the picture. Everything behind it shows through', behind: 'long veils of very thin see-through white tulle float in the air behind the person and show on both sides', here: 'a floating veil of very thin see-through white tulle' },
  { label: '轻盈水花', words: 'a graceful splash of clear water with fine sparkling drops is frozen in the air and sweeps in a curve in front of and around the lower part of the person', behind: 'a graceful splash of clear water with fine sparkling drops is frozen in the air behind the person in a wide curve and shows on both sides', here: 'a graceful splash of clear water with fine sparkling drops' },
  { label: '白色羽毛', words: `a few soft white feathers ${AIR}, ${NEAR}`, behind: 'soft white feathers float in the air behind the person, softly blurred', here: 'soft white feathers floating in the air' },
  { label: '肥皂泡', words: `a few small soap bubbles with soft rainbow colors ${AIR}, ${NEAR}`, behind: 'small soap bubbles with soft rainbow colors float in the air behind the person', here: 'small soap bubbles with soft rainbow colors' },
  { label: '萤火微光', words: `tiny warm glowing lights like fireflies ${AIR}, ${NEAR}. ${KEEPS}`, behind: `tiny warm glowing lights like fireflies float in the air behind the person, softly blurred. ${KEEPS}`, here: 'tiny warm glowing lights like fireflies' },
  { label: '蓝色蝴蝶', words: `a few delicate pale blue butterflies fly in the air around the person, ${NEAR}`, behind: 'a few delicate pale blue butterflies fly in the air behind the person', here: 'a few delicate pale blue butterflies' },
  { label: '薄雾', words: `thin soft white mist drifts along the lower edge of the picture. The person and the place above it are clear, with full contrast`, behind: `thin soft white mist drifts low in the place behind the person. ${KEEPS}`, here: 'thin soft white mist' },
]
/** Things around the person that an image model draws better than a calculation. */
const FANTASY_IDEAS: Idea[] = [
  { label: '发光翅膀', words: 'large translucent glowing wings of light behind the back of the person', here: 'large translucent glowing wings of light' },
  { label: '魔法阵', words: 'a large glowing magic circle with fine ornaments floating behind the person', here: 'a glowing magic circle with fine ornaments' },
  { label: '火焰', words: 'dynamic flames and glowing embers around and behind the person', here: 'one burning flame with a few embers' },
  { label: '水花', words: 'a dynamic ring of splashing clear water frozen in the air around the person', here: 'a dynamic splash of clear water frozen in the air' },
  { label: '丝带飞舞', words: 'long flowing silk ribbons flying in the air behind and around the person', here: 'long flowing silk ribbons flying in the air' },
  { label: '前景草穗', words: 'tall golden grass out of focus in the foreground along the lower edge and the corners', here: 'tall golden grass out of focus', front: true },
  { label: '冰晶', words: 'sharp glowing ice crystals growing from the ground behind the person', here: 'sharp glowing ice crystals' },
  { label: '闪电', words: 'bright branching lightning behind the person', here: 'bright branching lightning' },
]
export const MAGIC_GROUPS = [{ label: '四季', ideas: SEASON_IDEAS }, { label: '轻柔点缀', ideas: SOFT_IDEAS }, { label: '奇幻', ideas: FANTASY_IDEAS }] as const
export const MAGIC_IDEAS: Idea[] = MAGIC_GROUPS.flatMap(({ ideas }) => ideas)

/** Names neither shoes nor a position: a close-up would become a picture of the whole person. */
export const softPrompt = (words: string) => `Image 1 stays exactly the same view: the framing, the pose, every shape and its size, the face, the hair and the clothes. Nothing is moved or zoomed.
Only this is added, like in a finished cosplay photo: ${clean(words)}. The face stays free.
${DRESSED}\n${END}`
export const magicPrompt = (words: string) => `Add a special effect to image 1, like in a finished cosplay photo: ${clean(words)}.
The person stays exactly the same: same pose, position, size, face, hair, clothes and shoes. The place and the camera stay the same.
The effect casts its light on the person and the place.\n${END}`

/** The same, where a flat magenta shape was painted. A see-through one is not followed. */
export const placedMagicPrompt = (words: string) => `Image 1 has a flat magenta shape on it. Turn the magenta shape into this: ${clean(words)}. It has the same position, size and extent as the magenta shape, and there is none of it anywhere else. No magenta stays; where the effect is see-through the photo continues behind it.
The person stays exactly the same: same pose, position, size, face, hair, clothes and shoes. The place and the camera stay the same. The effect casts its light on what is near it.
${DRESSED}\n${END}`

export const POSE_IDEAS: Idea[] = [
  { label: '看向镜头', words: 'the head and eyes are turned to the camera' },
  { label: '站直', words: 'stands or sits up straight with open, relaxed shoulders' },
  { label: '手臂自然放松', words: 'both arms hang down relaxed beside the body' },
  { label: '双手叉腰', words: 'both hands rest on the hips' },
]
export const posePrompt = (words: string) => `Change only the pose of the person in image 1: ${clean(words)}.
The person keeps the same face, hair, body shape, clothes and shoes. The place, the light, the camera and the framing stay the same.
Natural anatomy with two arms and two legs.\n${END}`

export const OBJECT_SCREEN = (color: string) => `Replace the background of image 1 with one plain flat ${color} without any shadow or floor.
The main object stays exactly the same: same shape, position, size, colors and details, same camera and framing.`

export const blendPrompt = (words: string) => `Image 1 is a photo montage: ${clean(words) || 'an object'} was pasted into the middle of a photo. Make it one realistic photo.
The object keeps its shape, position, size, colors and details. It gets the light, color temperature and sharpness of the photo, clean edges, and a natural contact shadow where it touches something.
${REST}\n${END}`

/** Takes something out of the photo together with its shadow. The magenta shape covers it. */
export const emptyPrompt = (person: boolean) => `A part of image 1 is covered by a flat magenta shape where ${person ? 'a person' : 'an object'} was. Remove the magenta and show the empty place behind it: the surroundings continue there with the same material, lines and texture. Also remove the shadow and the reflection of the ${person ? 'person on the ground. Nobody is in the photo' : 'object. Its place stays empty: nobody sits or stands there'}. Add no new object and no new person.
Everything else stays exactly the same: same framing${person ? '' : ', people'}, objects, colors, light and sharpness. ${DRESSED}
One realistic photo without magenta. No text.`

export const settlePrompt = (person: boolean, words: string) => `Image 1 is a photo montage: ${person ? 'a person' : clean(words) || 'an object'} was cut out and pasted into the photo of a place. Make it one realistic photo.
${person ? 'The person keeps exactly the same position, size, pose, face, hair, clothes and shoes. They get' : 'The object keeps exactly the same position, size, shape, colors and details. It gets'} the light, color temperature and sharpness of the place, clean edges, and a soft natural shadow on the ground close to where ${person ? 'they touch' : 'it touches'} it, with a faint reflection if the ground is wet or polished. What lies in front of ${person ? 'them' : 'it'} stays in front.
The place and the framing stay exactly the same. ${DRESSED}\n${END}`

export const EXTEND_PROMPT = `Image 1 is a damaged photo: some parts along its edges are lost and only blurry smears are left there. Draw the lost parts completely new, detailed and sharp, as the same place seen with a wider lens. Whatever touches a smear runs on straight into it: the same surfaces, lines, perspective, light and colors. No frame or border around the photo, nothing that would not be there. No other people.
The sharp part stays exactly the same.
One realistic photo, sharp up to all edges. No text.`

/** The photo as another camera sees it is torn where the first one saw nothing. Naming furniture outdoors would bring a room. */
export const anglePrompt = (outdoors: boolean) => `Image 1 is a bad photo montage: a person was put into a place that is patched together, with blurry areas, cut edges, seams and things that end in the air. ${outdoors
  ? 'Draw the whole place new around the person as one real, sharp photo: the same kind of place, the same weather, sky, time of day and dull or bright light as in image 1, one continuous ground, one straight horizon, every surface running through without seams.'
  : 'Make it one real, sharp photo. Furniture, lamps, walls and other things that can be recognized stay where they are and are completed: what is cut off or blurry runs on to its natural end. One continuous floor, complete walls, every surface running through without seams.'}
The person stays exactly the same: same pose, position, size, view, face, hair, clothes and shoes. Same camera.
No other people, no new objects. One realistic photo, sharp up to all edges. No text.`

export const SHARPEN_PROMPT = `Image 1 is an enlarged, soft photo. Make it sharp and detailed as if it was taken with a longer lens: natural skin, hair, fabric and surfaces.
Everything stays exactly the same: same framing, people, faces, pose, clothes, objects, colors and light. ${DRESSED}\n${END}`
