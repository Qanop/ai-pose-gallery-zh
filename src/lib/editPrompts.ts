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

export interface Idea { label: string; words: string; /** The effect alone, for a painted place. */ here?: string; /** Lies in front of the person at the lower edge. */ front?: boolean; /** A gentle effect: how much, how large, and whether it lies only behind the person. */ soft?: (dose: Dose, behind: boolean) => string; /** How much of the drawing is laid over the photo at every amount, where words do not make it thin enough. */ veil?: readonly number[]; /** It has only this one position. */ fixed?: Depth; /** False when the size means nothing. */ sized?: false; /** Outdoors or through a window makes a difference. */ sky?: true; /** It can lie level or diagonal. */ slanted?: true; /** Something becomes different, or the photo becomes an artwork, instead of only a thing added. */ kind?: SoftKind }
export type Depth = 'around' | 'behind'
export type SoftKind = 'add' | 'change' | 'art'

export const REPAIR_IDEAS: Idea[] = [
  { label: '手与手指', words: 'the hand is natural with five well formed fingers' },
  { label: '假发边缘', words: 'the wig has a natural hairline without visible lace or edge, the hair falls naturally' },
  { label: '碎发', words: 'the hair is neat without stray single hairs' },
  { label: '衣服褶皱', words: 'the fabric is ironed and smooth, without creases, with its seams and pattern unchanged' },
  { label: '皮肤瑕疵', words: 'the skin has no spots or blemishes and keeps its natural texture and pores' },
  { label: '边缘干净', words: 'the outline between the person and the background is clean, without a light or dark fringe' },
]

/** From 1, hardly any and tiny, to 5. The model does not count, but it follows these words in this order. */
export interface Dose { amount: number; size: number; /** The sky is seen from a room through a window. The word window would draw one outdoors, and without it the walls would go. */ indoors?: boolean; slant?: Slant }
export type Slant = 'mixed' | 'level' | 'diagonal'
export const DOSE: Dose = { amount: 2, size: 2 }
export const DOSES = 5
const at = (list: readonly string[], step: number) => list[Math.min(DOSES, Math.max(1, Math.round(step))) - 1]
const MANY = ['only two', 'four or five', 'about ten', 'many', 'very many']
/** For what nobody counts, such as dust. */
const FINE = ['only a few', 'a few scattered', 'some', 'many', 'very many']
const SIZES = ['tiny', 'small', 'medium-sized', 'large', 'very large']
const WIDTHS = ['very thin, string-like', 'narrow', 'medium-wide', 'wide', 'very wide']
const KEEPS = 'The photo keeps its brightness and colors'
const place = (behind: boolean) => (behind ? 'behind the person' : 'in front of and around the person')

/** Gentle things in the air. "On the ground" or "at the feet" would make the model zoom out of a close-up until they fit. */
const things = (label: string, thing: string, { tail = '', many = MANY } = {}): Idea => ({
  label, words: thing, here: thing,
  soft: ({ amount, size }, behind) => `${at(many, amount)} ${at(SIZES, size)} ${thing} float in the air ${place(behind)}${amount < 2 ? ', with nothing else in the air' : ''}${!behind && size > 3 ? ', close to the camera and softly blurred' : ''}${tail && `. ${tail}`}`,
})
const cloth = (label: string, one: string, many: string, fabric: string): Idea => ({
  label, words: `${one} of ${fabric}`, here: `a floating ${one} of ${fabric}`,
  soft: ({ amount, size }, behind) => {
    const single = amount < 3, piece = `${at(['one short', 'one long', 'two long', 'three long', 'many long'], amount)} ${at(WIDTHS, size)} flowing ${single ? one : many} of ${fabric}`
    return behind ? `${piece} ${single ? 'flies' : 'fly'} through the air behind the person in a wide curve and ${single ? 'shows' : 'show'} on both sides`
      : `${piece} ${single ? 'floats' : 'float'} in the air ${size < 3 ? 'in front of the person' : 'close to the camera, softly blurred,'} and ${single ? 'sweeps' : 'sweep'} along the lower edge and up one side of the picture`
  },
})
const SEEDS = 'white dandelion seeds with fine fluffy hairs'
const SEASON_IDEAS: Idea[] = [
  things('春日花瓣', 'pale pink cherry blossom petals'),
  {
    label: '夏日微风', words: SEEDS, here: `${SEEDS} floating in soft warm sunlight`,
    soft: ({ amount, size }, behind) => `a bright airy summer day: soft warm sunlight ${behind ? 'falls in from behind the person' : 'on the person and the place'}, and ${at(MANY, amount)} ${at(SIZES, size)} ${SEEDS} float in the air ${place(behind)}${behind || amount < 3 ? '' : `, with ${at(['', '', 'a few', 'some', 'many'], amount)} blurred fresh green leaves in the corners of the picture`}. The face is bright, and skin, hair and clothes keep their full colors`,
  },
  things('秋日落叶', 'autumn leaves in red, orange and gold'),
  {
    label: '冬日积雪', words: 'fresh white snow', here: 'a soft layer of fresh white snow',
    soft: ({ amount, size }, behind) => `${at(['only a few', 'some', 'gentle snowfall with', 'heavy snowfall with', 'very dense snowfall with'], amount)} ${at(SIZES, size)} soft snowflakes in the air ${place(behind)}${at(['. No snow lies anywhere', ', and a thin dusting of snow like powdered sugar on the upper edges of the things in the place', ', and fresh white snow lies on top of the things in the place', ', and a thick layer of fresh white snow lies on everything in the place', ', and very deep fresh white snow lies on everything in the place'], amount)}${behind || amount < 3 ? '' : ' and lightly on the hair and shoulders'}`,
  },
]
const SOFT_IDEAS: Idea[] = [
  things('蒲公英', SEEDS),
  cloth('红绸飘带', 'ribbon', 'ribbons', 'thin translucent red silk fabric'),
  cloth('白色薄纱', 'veil', 'veils', 'very thin see-through white tulle'),
  {
    label: '轻盈水花', words: 'clear water', here: 'a graceful splash of clear water with fine sparkling drops',
    soft: ({ amount, size }, behind) => `${at(['a light spray', 'a small light splash', 'a graceful splash', 'a large splash', 'a huge dynamic splash'], amount)} of clear water with ${at(SIZES, size)} sparkling drops is frozen in the air and sweeps in a curve ${behind ? 'behind the person, visible on both sides' : 'in front of and around the lower part of the person'}`,
  },
  things('白色羽毛', 'soft white feathers'),
  things('肥皂泡', 'soap bubbles with soft rainbow colors'),
  things('萤火微光', 'round warm glowing points of light', { tail: KEEPS }),
  things('蓝色蝴蝶', 'delicate pale blue butterflies'),
  things('金色亮片', 'pieces of fine shiny gold glitter', { many: FINE }),
  {
    label: '彩色烟雾', words: 'soft colored smoke', here: 'soft pale blue and violet smoke',
    soft: ({ amount, size }, behind) => `${at(['a single thin wisp', 'a few thin wisps', 'soft clouds', 'thick clouds', 'very thick clouds'], amount)} of pale blue and violet smoke, like from a smoke bomb at a cosplay shoot, ${at(['very close to one edge', 'along one edge', 'on both sides', 'on both sides and along the lower edge', 'in most'], size)} of the picture, ${behind ? 'behind the person' : 'around the person'}. The person is clear`,
  },
  {
    label: '前景花朵', words: 'blurred flowers', here: 'soft blurred pink and white flowers',
    soft: ({ amount, size }, behind) => behind ? `${at(MANY, amount)} ${at(SIZES, size)} soft pink and white flowers, blurred, in the place behind the person`
      : `${at(MANY, amount)} ${at(SIZES, size)} pink and white flowers very close to the camera, strongly blurred, ${amount < 3 ? 'in one lower corner' : 'in the corners'} of the picture, as when a photographer shoots through flowers`,
  },
]
const POWER = ['very faint', 'faint', 'soft', 'bright', 'very bright']
/** What portrait photographers do with haze, sun and things before the lens. */
const LIGHT_IDEAS: Idea[] = [
  {
    label: '薄雾', words: 'soft white mist', here: 'thin soft white mist', veil: [0.45, 0.65, 0.85, 1, 1],
    soft: ({ amount, size }, behind) => `${at(['very thin', 'thin', 'light', 'thick', 'very dense'], amount)} soft white mist drifts ${behind ? 'behind the person ' : ''}${at(['along the lower edge', 'low along the lower edge', 'in the lower quarter', 'in the lower third', 'in the lower half'], size)} of the picture. The person${behind ? '' : ' above it'} is clear, with full contrast. ${KEEPS}`,
  },
  {
    label: '风中微粒', words: 'fine dust in the wind', here: 'fine bright dust particles blown by the wind',
    soft: ({ amount, size }, behind) => `${at(FINE, amount)} ${at(SIZES, size)} bright dust particles and fine fibers are blown through the air by the wind from one side, ${place(behind)}, some as short soft streaks. ${KEEPS}`,
  },
  {
    label: '光束', words: 'beams of light', here: 'soft beams of light in slightly hazy air',
    soft: ({ amount, size }, behind) => `${at(POWER, amount)} warm ${at(WIDTHS, size)} beams of light shine in from one upper corner through slightly hazy air ${behind ? 'behind the person' : 'and touch the person'}. The rest of the photo keeps its colors`,
  },
  {
    label: '逆光光晕', words: 'backlight', here: 'a soft warm glow of the low sun',
    soft: ({ amount, size }, behind) => `the low sun shines from behind at one side: a ${at(POWER, amount)} warm ${at(SIZES, size)} glow at the edge of the picture${behind ? '' : ' with a soft lens flare'}, and a thin bright rim of light on the hair and shoulders. The face is well lit`,
  },
  {
    label: '身后灯光', words: 'a lamp behind the person', here: 'a round soft white glow', veil: [0.4, 0.6, 0.8, 1, 1],
    soft: ({ amount, size }, behind) => `${at(POWER, amount)} white light from behind the person${behind ? '' : ` makes ${at(['a hair-thin', 'a thin', 'a clear', 'a wide', 'a very wide'], size)} bright rim along the edges of the hair, shoulders and arms, and`} brightens ${at(['a very small area', 'a small area', 'an area', 'a large area', 'most'], size)} of the wall behind the back, fading out very softly. All other things and lights in the place stay. The face is well lit`,
  },
  {
    label: '霓虹灯光', words: 'neon light', here: 'soft pink and blue neon light', veil: [0.35, 0.55, 0.8, 1, 1],
    soft: ({ amount, size }, behind) => `${at(POWER, amount)} pink neon light from the left and blue neon light from the right, ${at(['only at the very edges', 'at the edges', 'on both sides', 'on most', 'on all'], size)} ${behind ? 'of the wall behind the person' : 'of the picture and as a thin colored rim on the hair and shoulders'}. The face keeps its natural color`,
  },
  {
    label: '棱镜虹彩', words: 'prism light', here: 'a soft blurred rainbow reflection',
    soft: ({ amount, size }, behind) => `${at(['one', 'one or two', 'three', 'several', 'many'], amount)} ${at(SIZES, size)} ${amount < 4 ? 'faint ' : ''}soft blurred rainbow light reflections of a glass prism ${behind ? 'on the wall behind the person' : 'right before the lens, at the edges of the picture'}. The rest of the photo keeps its colors`,
  },
  {
    label: '小灯光斑', words: 'fairy lights', here: 'round blurred warm fairy lights',
    soft: ({ amount, size }, behind) => `${at(MANY, amount)} ${at(SIZES, size)} round blurred warm lights of a fairy light string ${behind ? 'in the place behind the person' : 'very close to the camera, in the corners of the picture'}. ${KEEPS}`,
  },
  {
    label: '树叶光影', words: 'shadows of leaves', here: 'soft shadows of leaves and spots of sunlight',
    soft: ({ amount, size }, behind) => `${at(POWER, 6 - amount)} sunlight falls through a tree outside the picture: ${at(['a few very faint', 'a few faint', 'soft', 'clear', 'many strong dark'], amount)} ${at(SIZES, size)} shadows of leaves lie ${behind ? 'on the wall behind the person' : 'on the wall and lightly on the clothes'}. No tree or leaf is in the picture`,
  },
]
const CLOUDS = ['one', 'two or three', 'several', 'many', 'very many']
const sky = (label: string, here: string, words: (dose: Dose) => string, more: Partial<Idea> = {}): Idea => ({
  label, words: here, here, kind: 'change', fixed: 'behind', sky: true,
  soft: (dose) => `the ${dose.indoors ? 'sky, also where it is seen through a window,' : 'visible sky'} becomes ${words(dose)}. What stands before the sky stays as it is`, ...more,
})
/** Wind, strokes, streaks and several cirrus clouds fan out from the person like the trails of planes. Smudges do not. */
const wisps = ({ amount, size, slant = 'mixed' }: Dose) => {
  const large = at(SIZES, size), rest = 'and the rest of the sky is empty'
  if (amount < 2) return slant === 'mixed' ? `one single ${large} feathery cirrus cloud on one side, ${rest}`
    : `one single ${large} soft smudge of thin white cloud, blurred ${slant === 'level' ? 'from left to right' : 'diagonally'}. It covers only a part of the sky, its ends fade out, ${rest}`
  const way = { mixed: 'scattered irregularly at different heights, most lying level and one or two tilted', level: 'at different heights, all lying flat and level like the horizon', diagonal: 'short and irregular like pulled cotton, scattered at different heights, each one tilted upwards to the right' }[slant]
  return `${at(['', 'two', 'a few', 'several', 'many'], amount)} separate ${large} soft smudges of thin hazy white cloud, ${way}. Their ends fade out${amount < 5 ? `, ${rest}` : ''}`
}
const DAY = 'and the place has fresh sunny daylight'
const SKY_IDEAS: Idea[] = [
  sky('晴朗蓝天', 'a clear blue sky', ({ amount }) => `a clear ${at(['very pale', 'light', 'fresh', 'deep', 'very deep saturated'], amount)} blue sky without any cloud, ${DAY}`, { sized: false }),
  sky('丝状薄云', 'a blue sky with a thin smeared white cloud', (dose) => `a clear blue sky with ${wisps(dose)}, ${DAY}`, { slanted: true }),
  sky('蓬松白云', 'a blue sky with fluffy white clouds', ({ amount, size }) => `a clear blue sky with ${at(CLOUDS, amount)} ${at(SIZES, size)} fluffy white clouds, ${DAY}`),
  sky('日落天空', 'a sunset sky in pink, orange and violet', ({ amount, size }) => `a ${at(['very pale', 'pale', 'soft', 'glowing', 'very intense glowing'], amount)} sunset sky in pink, orange and violet with ${at(SIZES, size)} clouds, and the place and the person have soft warm evening light. The face is well lit`, { fixed: 'around' }),
  sky('星空', 'a night sky with stars', ({ amount, size }) => `a deep blue night sky with ${at(FINE, amount)} ${at(SIZES, size)} bright stars, and the place lies in soft blue night light. A softbox lights the person, so the face, the skin and the clothes are bright with their full natural colors`),
  sky('彩虹', 'a rainbow', ({ amount, size }) => `a blue sky with light clouds and one ${at(POWER, amount)} ${at(WIDTHS, size).replace(', string-like', '')} rainbow`),
  {
    label: '天空背景布', words: 'a backdrop with a sky', here: 'a soft blue sky with white clouds', kind: 'change', fixed: 'behind',
    soft: ({ amount, size }) => `the wall behind the person becomes a large seamless photo studio backdrop, painted as a soft blue sky with ${at(CLOUDS, amount)} ${at(SIZES, size)} white clouds, softly blurred`,
  },
]
/** Looks that a calculation cannot draw. */
const STYLE_IDEAS: Idea[] = [
  {
    label: '镜头涂抹', words: 'a smudged lens', here: 'soft smeared streaks of light', kind: 'change', fixed: 'behind',
    soft: ({ amount, size }) => `${at(POWER, amount)} dreamy smudges, as from a lens filter with petroleum jelly on its rim: soft smeared streaks and glow ${at(['only in the corners', 'along the edges', 'in a wide area along the edges', 'in the whole outer half', 'everywhere around the person'], size)} of the picture. The face is sharp`,
  },
  {
    label: '雨滴玻璃', words: 'a wet window pane', here: 'clear rain drops on glass', fixed: 'around',
    soft: ({ amount, size }) => `the photo is taken through a clear glass pane with ${at(MANY, amount)} ${at(SIZES, size)} rain drops${amount > 2 ? ' and thin trails of water' : ''} on it, close to the lens and softly blurred`,
  },
  {
    label: '动感背景', words: 'motion blur', here: 'horizontal streaks of motion blur', kind: 'change', fixed: 'behind', sized: false,
    soft: ({ amount }) => `the background keeps its things and colors but is smeared by ${at(['a hint of', 'a little', 'clear', 'strong', 'extreme'], amount)} horizontal motion blur, as when a fast movement is followed. The person is sharp`,
  },
  {
    label: '手绘涂鸦', words: 'doodles', here: 'hand-drawn white and pink stars and hearts', kind: 'art', fixed: 'behind',
    soft: ({ amount, size }) => `${at(MANY, amount)} ${at(SIZES, size)} simple hand-drawn doodles in white and pastel pink marker lines on the picture around the person: stars, hearts, sparkles and curved lines. The person and the place stay a real photo`,
  },
  {
    label: '动漫背景', words: 'an anime background', here: 'hand-painted anime scenery', kind: 'art', fixed: 'behind', sized: false,
    soft: ({ amount }) => `the place behind the person becomes ${at(['a real photo with a slightly painted touch', 'a soft painting', 'a hand-painted anime background', 'a colorful hand-painted anime background with clear outlines', 'a flat, very colorful cel-shaded anime background with strong black outlines'], amount)}, with the same things in the same positions. The person stays a real photo`,
  },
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
export const MAGIC_GROUPS: readonly { label: string; ideas: Idea[]; note?: string }[] = [{ label: '四季', ideas: SEASON_IDEAS }, { label: '轻柔点缀', ideas: SOFT_IDEAS }, { label: '光与空气', ideas: LIGHT_IDEAS }, { label: '天空', ideas: SKY_IDEAS, note: '只改变看得到的天空。照片里没有天空时，请用「天空背景布」。' }, { label: '画面风格', ideas: STYLE_IDEAS }, { label: '奇幻', ideas: FANTASY_IDEAS }]
export const MAGIC_IDEAS: Idea[] = MAGIC_GROUPS.flatMap(({ ideas }) => ideas)

/** Names neither shoes nor a position: a close-up would become a picture of the whole person. */
export const softPrompt = (words: string, kind: SoftKind = 'add') => `Image 1 stays exactly the same view: the framing, the pose, every shape and its size, the face, the hair and the clothes. Nothing is moved or zoomed.
Only this is ${kind === 'change' ? 'changed' : 'added'}, like in a finished cosplay photo: ${clean(words)}. The face stays free.
${DRESSED}\n${kind === 'art' ? 'One picture. No text.' : END}`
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

/** A second pass over a finished photo. Soft light and mist count as blur for the model, so effects come after it. */
export const DETAIL_PROMPT = `Repair this photo: remove the blur, make the eyes, face and hands sharp and correct, add fine detail to hair, fabric and materials. The skin is clean and natural.
The person, the pose, the clothes, the framing, the colors and the background stay exactly the same. ${DRESSED}\n${END}`
