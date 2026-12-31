// The light of a photo, read by the model on ComfyUI and calculated from its surfaces, and how to build it again.
import { t } from '@/i18n'
import { DESCRIBE_LOADER, DESCRIBE_NODE, FACE_QUESTION } from '@/lib/describe'
import { type FaceBox, type LightFit, luminance } from '@/lib/lightFit'
import type { Pixels } from '@/lib/roomCamera'
import type { Edit } from '@/lib/photoLook'

export const SOURCES = ['window', 'sun', 'sky', 'softbox', 'flash', 'ring', 'lamp', 'mixed'] as const
export type LightSource = (typeof SOURCES)[number]
export type BackLight = 'left' | 'right' | 'both' | 'none'
export type Backdrop = 'bright' | 'middle' | 'dark'
/** What somebody has at hand to build the light. */
export type Gear = 'window' | 'lamp'

export interface LightReading {
  source: LightSource
  /** Shadows with a clear border. */
  hard: boolean
  /** Light on the face, seen from above: 0 is the camera, 90 the right edge of the picture, -90 the left, 180 behind. */
  side: number
  /** Degrees above the eyes; negative is below. */
  height: number
  /** From the front and without a direction. */
  even: boolean
  /** Between the bright and the dark side of the face. */
  stops: number
  back: BackLight
  backdrop: Backdrop
  /** Warm and cool light together. */
  mixed: boolean
  /** Brightness of the face against middle gray, in stops. Missing when there is no face. */
  face?: number
  /** The direction was calculated from the face, not guessed. */
  measured?: boolean
}

export interface LightSetup {
  id: string
  name: string
  url: string
  reading?: LightReading
  mine?: { url: string; reading?: LightReading; /** Missing: the calculated one. */ edit?: Edit; strength: number }
}

export const DEFAULT_LIGHT: LightReading = { source: 'window', hard: false, side: -45, height: 25, even: false, stops: 2, back: 'none', backdrop: 'middle', mixed: false }

const QUESTIONS = {
  light: `You explain the light of a photo to a photographer. Look closely before you answer.
Answer with exactly these lines, one choice from each list, nothing else:
SOURCE: window | sun | open sky | softbox | bare flash | ring light | lamp | mixed lamps
EDGES: hard | soft (hard when any shadow or patch of light on the person, the hair, the wall or the floor has a crisp edge, as from the sun or a bare flash; soft when all shadows fade slowly)
FROM: left | right | front (the side of the picture the main light comes from)
BEHIND: left | right | both | none (a bright outline on the hair or shoulders made by light from behind; on which side of the picture)
BACKDROP: bright | middle | dark
MIX: one color | two colors (are warm and cool light both there)`,
  // Asked apart: in the list above the model overlooks direct sun.
  patches: 'Does direct light, for example sunlight through a window, make bright patches or stripes with a clear border on the person, the clothes, the hair, the wall or the floor of this photo? Look at chest, shoulders, hair, legs and floor. Answer only yes or no.',
  face: FACE_QUESTION,
}
export type LightAnswers = Record<keyof typeof QUESTIONS, string>

const scaled = { class_type: 'ImageScaleToTotalPixels', inputs: { image: ['image', 0], upscale_method: 'lanczos', megapixels: 0.6, resolution_steps: 1 } }

export const lightWorkflow = (image: string) => ({
  model: { class_type: DESCRIBE_LOADER.node, inputs: { clip_name: DESCRIBE_LOADER.file, type: 'stable_diffusion', device: 'default' } },
  image: { class_type: 'LoadImage', inputs: { image } },
  small: scaled,
  ...Object.fromEntries(Object.entries(QUESTIONS).flatMap(([name, prompt]) => [
    [`ask_${name}`, { class_type: DESCRIBE_NODE, inputs: { clip: ['model', 0], 'images.image1': ['small', 0], max_length: 120, sampling_mode: 'off', thinking: false, prompt } }],
    [name, { class_type: 'PreviewAny', inputs: { source: [`ask_${name}`, 0] } }],
  ])),
})

/** The direction of every surface as a picture. */
export const surfaceWorkflow = (image: string, loader: { node: string; input: string; file: string }) => ({
  image: { class_type: 'LoadImage', inputs: { image } },
  small: scaled,
  model: { class_type: loader.node, inputs: { [loader.input]: loader.file } },
  space: { class_type: 'MoGeInference', inputs: { moge_model: ['model', 0], image: ['small', 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 1, force_projection: true, apply_mask: true, refine_steps: 0 } },
  normals: { class_type: 'MoGeRender', inputs: { moge_geometry: ['space', 0], output: 'normal_opengl' } },
  surfaces: { class_type: 'PreviewImage', inputs: { images: ['normals', 0] } },
})

/** The model counts from 0 to 1000 in both directions. */
export function faceBox(answer: string): FaceBox | null {
  const numbers = answer.match(/\[([^\]]+)\]/)?.[1].split(',').map(Number)
  if (numbers?.length !== 4 || numbers.some((n) => !Number.isFinite(n))) return null
  const [left, top, right, bottom] = numbers.map((n) => Math.min(1, Math.max(0, n / 1000)))
  return right - left > 0.02 && bottom - top > 0.02 ? { left, top, right, bottom } : null
}

/** Middle brightness of the inner face against middle gray, in stops. */
export function faceStops({ data, width, height }: Pixels, face: FaceBox): number {
  const values: number[] = []
  const w = face.right - face.left, h = face.bottom - face.top
  for (let y = Math.floor((face.top + h * 0.3) * height); y < (face.bottom - h * 0.15) * height; y++) for (let x = Math.floor((face.left + w * 0.25) * width); x < (face.right - w * 0.25) * width; x++) values.push(luminance(data, (y * width + x) * 4))
  values.sort((a, b) => a - b)
  return values.length ? Math.log2(Math.max(values[values.length >> 1], 1e-3) / 0.18) : 0
}

const SOURCE_WORDS: [RegExp, LightSource][] = [[/window/, 'window'], [/sky/, 'sky'], [/sun/, 'sun'], [/softbox/, 'softbox'], [/flash/, 'flash'], [/ring/, 'ring'], [/mixed/, 'mixed'], [/lamp/, 'lamp']]
/** Below this the face shows no direction. */
const EVEN = 0.15

export function readAnswers(answers: LightAnswers, fit: LightFit | null, face?: number): LightReading {
  const line = (name: string) => answers.light.match(new RegExp(`${name}\\s*:\\s*(.+)`, 'i'))?.[1].trim().toLowerCase() ?? ''
  const pick = <T extends string>(name: string, choices: readonly T[], other: T) => choices.find((choice) => line(name).startsWith(choice)) ?? other
  const source = SOURCE_WORDS.find(([word]) => word.test(line('SOURCE')))?.[1] ?? 'window'
  const from = pick('FROM', ['left', 'right', 'front'], 'front')
  // The shadow of a flash next to the head looks like an outline to the model.
  const flash = source === 'flash' || source === 'ring'
  // A face seen from the side or half covered by hair shows little; then the model decides whether there is a direction.
  const clear = fit && fit.fit >= EVEN ? fit : null
  const even = !clear && (flash || (Boolean(fit) && from === 'front'))
  return {
    source,
    hard: line('EDGES').startsWith('hard') || /^\W*yes/i.test(answers.patches),
    side: even ? 0 : clear ? Math.round(clear.side) : { left: -45, right: 45, front: 0 }[from],
    height: even ? 10 : clear ? Math.round(clear.height) : 25,
    even,
    stops: fit ? Math.round(fit.stops * 10) / 10 : 2,
    back: even && flash ? 'none' : pick('BEHIND', ['left', 'right', 'both', 'none'], 'none'),
    backdrop: pick('BACKDROP', ['bright', 'middle', 'dark'], 'middle'),
    mixed: line('MIX').startsWith('two'),
    ...(face !== undefined && { face: Math.round(face * 10) / 10 }),
    ...((clear || (fit && even)) && { measured: true }),
  }
}

export const DAYLIGHT: LightSource[] = ['window', 'sun', 'sky']

/** The strong light is behind the person, and what reaches the face was thrown back by a wall, a curtain or the floor. */
export const isBounced = ({ back, source, side, height, even }: LightReading) =>
  !even && (back === 'left' || back === 'right') && DAYLIGHT.includes(source) && (height < -10 || (Math.abs(side) > 20 && side > 0 !== (back === 'right')))

export type Pattern = 'bounced' | 'even' | 'under' | 'butterfly' | 'front' | 'loop' | 'rembrandt' | 'split' | 'behind'

export function lightPattern(light: LightReading): Pattern {
  const { side, height, even } = light
  const turn = Math.abs(side)
  if (isBounced(light)) return 'bounced'
  if (even) return 'even'
  if (height < -15) return 'under'
  if (turn < 20) return height >= 25 ? 'butterfly' : 'front'
  if (turn < 45) return 'loop'
  if (turn < 70) return 'rembrandt'
  return turn < 115 ? 'split' : 'behind'
}

/** Name and effect. */
export function patternText(pattern: Pattern): { name: string; why: string } {
  switch (pattern) {
    case 'bounced': return { name: t('逆光加反射补光'), why: t('强光在人物身后，勾出发丝与轮廓；脸处在阴影里，由墙面、窗帘或地面反射回来的柔光照亮，所以皮肤干净而画面依然明亮。') }
    case 'even': return { name: t('平光'), why: t('光从镜头方向均匀照来，脸上几乎没有阴影，皮肤显得平滑，立体感较弱。') }
    case 'under': return { name: t('底光'), why: t('光从下方照来，阴影向上，气氛戏剧化或神秘。') }
    case 'butterfly': return { name: t('蝴蝶光'), why: t('光在镜头正上方，鼻下出现小片对称阴影，突出颧骨，常用于美妆与时尚。') }
    case 'front': return { name: t('正面光'), why: t('光靠近镜头，阴影落在人物身后，颜色饱满，画面直接。') }
    case 'loop': return { name: t('环形光'), why: t('光稍微偏向一侧并高于眼睛，鼻影短而斜，自然耐看，适合大多数脸型。') }
    case 'rembrandt': return { name: t('伦勃朗光'), why: t('光来自侧上方，暗侧脸颊留下一小块三角形亮区，立体而有情绪。') }
    case 'split': return { name: t('侧光'), why: t('光来自正侧面，一半脸亮、一半脸暗，质感与对比最强。') }
    case 'behind': return { name: t('侧逆光'), why: t('光从侧后方掠过，只照亮轮廓与一小部分脸，气氛强烈。') }
  }
}

export function sourceText(source: LightSource): string {
  switch (source) {
    case 'window': return t('窗光')
    case 'sun': return t('太阳')
    case 'sky': return t('天空散射光')
    case 'softbox': return t('柔光箱')
    case 'flash': return t('直射闪光灯')
    case 'ring': return t('环形灯')
    case 'lamp': return t('灯')
    case 'mixed': return t('多种灯光')
  }
}

/** The bright white room of lifestyle photos: soft light from one side, and so much of it thrown back that shadows stay faint. */
export const isAiry = ({ hard, even, stops, back, backdrop }: LightReading) => !hard && !even && back === 'none' && backdrop === 'bright' && stops <= 1

/** Where the strongest light stands. */
export const mainSide = (light: LightReading) => (isBounced(light) ? (light.back === 'right' ? 140 : -140) : light.even ? 0 : light.side)

/** Naming a lamp or a window puts it in the picture, so the words are about the light only. */
const LIGHT_NAMES: Record<LightSource, [string, string]> = {
  window: ['daylight', '自然窗光'], sun: ['sunlight', '阳光'], sky: ['open daylight', '天空散射光'], softbox: ['studio light', '影棚光'],
  flash: ['direct flash', '直射闪光'], ring: ['frontal beauty light', '正面环形光'], lamp: ['artificial light', '灯光'], mixed: ['artificial light', '多种灯光'],
}
const LEFT_RIGHT = { left: ['left', '左侧'], right: ['right', '右侧'] } as const

/**
 * The light for an image model: short facts about where it comes from and what it does to the person.
 * With `place`, the person is in a scene that was photographed in another light, so the words also say what becomes of that.
 */
export function lightWords(light: LightReading, language: 'en' | 'zh', place = false): string {
  const en = language === 'en'
  const say = (english: string, chinese: string) => (en ? english : chinese)
  const { source, hard, height, even, stops, back, backdrop, mixed } = light
  const bounced = isBounced(light)
  const name = LIGHT_NAMES[source][en ? 0 : 1]
  const at = (right: boolean) => LEFT_RIGHT[right ? 'right' : 'left'][en ? 0 : 1]
  const [lit, dark] = [at(light.side > 0), at(light.side <= 0)]
  const turn = Math.abs(light.side)
  const from = even || turn < 20
    ? say('from the camera', '从镜头方向照来')
    : turn >= 160
      ? say('from directly behind the person', '从人物正后方照来')
      : turn < 70
        ? say(`from the front ${lit} of the picture`, `从画面${lit}前方照来`)
        : turn < 115
          ? say(`from the ${lit} side of the picture`, `从画面${lit}照来`)
          : say(`from behind the person on the ${lit}`, `从人物身后${lit}照来`)
  const level = even ? '' : height < -15 ? say(', from below the face', '，低于脸部') : height >= 40 ? say(', high above the head', '，高于头顶') : height >= 13 ? say(', a little above the eyes', '，略高于眼睛') : ''
  const quality = hard ? say('hard', '硬朗的') : say('soft', '柔和的')
  const edges = hard ? say('Shadows and patches of light have crisp edges', '阴影与亮斑边缘清晰') : say('Shadows are soft and fade slowly', '阴影柔和，过渡缓慢')
  const parts = bounced
    ? [
        say(`strong ${quality} ${name} from behind the person on the ${at(back === 'right')}`, `强烈${quality}${name}从人物身后${at(back === 'right')}照来`),
        say(`It makes a bright glowing edge on the hair, shoulder and arm on the ${at(back === 'right')}`, `在${at(back === 'right')}的头发、肩膀与手臂上勾出明亮的轮廓`),
        say(`The face is in the shade, softly lit by light reflected from the ${lit}`, `脸部处在阴影中，由${lit}的反射光柔和照亮`),
        hard ? edges : '',
      ]
    : [
        say(`${quality} ${name} ${from}${level}`, `${quality}${name}${from}${level}`),
        even ? say('The face is lit evenly, almost without shadows', '脸部受光均匀，几乎没有阴影') : edges,
        even || turn < 20 || stops < 1.5
          ? ''
          : stops < 3.2
            ? say(`The ${dark} side of the face and body is clearly darker`, `脸与身体的${dark}明显较暗`)
            : say(`The ${dark} side of the face and body falls into deep shadow`, `脸与身体的${dark}沉入深色阴影`),
        back === 'none'
          ? ''
          : back === 'both'
            ? say('Light from behind makes a bright edge on both sides of the hair and shoulders', '身后的光在头发与肩膀两侧勾出亮边')
            : say(`Light from behind makes a bright edge on the hair and shoulder on the ${at(back === 'right')}`, `身后的光在${at(back === 'right')}的头发与肩膀上勾出亮边`),
      ]
  return [
    // "High-key" burned the walls out and "white walls" painted a brick wall white; without the colors all came out pale.
    isAiry(light) ? say('bright and airy picture, soft light shadows, black stays black, all things, skin and clothes keep their full saturated colors', '画面明亮通透，阴影很浅，黑色依然是黑色，所有物品、皮肤与衣服保持饱满的颜色') : '',
    ...(place ? placeWords(light, say) : []),
    ...parts,
    place ? '' : backdrop === 'bright' ? say('The background is brighter than the person', '背景比人物亮') : backdrop === 'dark' ? say('The background is darker than the person', '背景比人物暗') : '',
    mixed ? say('Warm and cool light meet in the picture', '画面中冷暖光并存') : '',
  ].filter(Boolean).join(say('. ', '；'))
}

/** They come first: otherwise the image model keeps the light of the scene picture, and a dark setup changes almost nothing. */
function placeWords(light: LightReading, say: (english: string, chinese: string) => string): string[] {
  const { source, hard, backdrop } = light
  const day = DAYLIGHT.includes(source)
  if (backdrop === 'dark') return [
    say('low-key picture', '暗调画面'),
    say(`The daylight of the place is ${day ? 'weak' : 'switched off'} and the place is dim, its walls and ground are dark, in deep shadow`, `场景中的日光${day ? '很弱' : '已熄灭'}，环境昏暗，墙面与地面沉入阴影`),
    say('The main light falls only on the person', '主光只照在人物身上'),
  ]
  return [
    hard && day ? '' : say('No sunlight and no sun patches on the walls, the curtains and the ground', '墙面、窗帘与地面上没有阳光与光斑'),
    isAiry(light)
      ? say('Much soft light on the walls and the ground, which keep their material and color', '墙面与地面受光充足柔和，材质与颜色保持不变')
      : backdrop === 'bright' ? say('The walls and the ground are bright', '墙面与地面明亮') : '',
  ].filter(Boolean)
}

export interface GuideStep { title: string; text: string[] }

/** How to build this light again, in the order of work. */
export function lightGuide(light: LightReading, gear: Gear): GuideStep[] {
  const bounced = isBounced(light)
  const side = mainSide(light)
  const deg = Math.round(Math.abs(side) / 5) * 5
  const height = bounced ? 35 : light.height
  // Hard light needs distance; soft light has to be close.
  const m = light.hard ? 3 : 1.5
  const cm = Math.round((Math.tan((Math.min(60, Math.abs(height)) * Math.PI) / 180) * m * 100) / 10) * 10
  const window = gear === 'window'

  const main = [
    deg < 15
      ? window ? t('相机背对窗户，让人物面向窗户站好。') : t('把主灯放在镜头正后方或紧贴镜头。')
      : side > 0
        ? window ? t('转动人物与相机，直到窗户在画面右侧，与镜头方向约成 {deg}°（90° 为正侧面，180° 为人物身后）。', { deg }) : t('把主灯放在画面右侧，与镜头方向约成 {deg}°（90° 为正侧面，180° 为人物身后）。', { deg })
        : window ? t('转动人物与相机，直到窗户在画面左侧，与镜头方向约成 {deg}°（90° 为正侧面，180° 为人物身后）。', { deg }) : t('把主灯放在画面左侧，与镜头方向约成 {deg}°（90° 为正侧面，180° 为人物身后）。', { deg }),
    Math.abs(height) < 13
      ? t('光的中心与眼睛同高。')
      : height > 0
        ? window ? t('光应从眼睛上方约 {deg}° 照来：让人物坐低一些，或遮住窗户下半部分。', { deg: Math.round(height / 5) * 5 }) : t('距离 {m} 米时，灯的中心比眼睛高约 {cm} 厘米，对准人物。', { m, cm })
        : window ? t('光从下方照来：让光先落在地面、桌面或白板上，再反射到脸上。') : t('距离 {m} 米时，灯的中心比眼睛低约 {cm} 厘米，对准人物。', { m, cm }),
  ]

  const quality = light.hard
    ? window
      ? [t('需要直射的阳光：拉开纱帘，选太阳较低的上午或傍晚。阴影边缘应当清晰。'), t('用窗帘缝隙、百叶窗或黑卡控制亮斑落在哪里，避免直接照在眼睛上。')]
      : [t('使用小而裸的光源：直射闪光灯或标准罩，距离约 3 米，不加柔光箱。'), t('想要一块块的亮斑，就在灯前放带缝的板子或百叶窗。')]
    : window
      ? [t('不要让阳光直接照进来：用北向的窗、阴天，或挂一层白色纱帘。'), t('人物离窗约 1 米；越近越柔，明暗过渡也越快。')]
      : [t('使用大而近的光源：90-120 厘米的柔光箱或柔光伞，距离 1-1.5 米。'), t('没有柔光箱时，把灯打向白墙或白布，用反射光。')]

  const fill = bounced
    ? [light.side > 0 ? t('脸由反射光照亮：在画面右侧、靠近镜头处放一块大白板或白布，低一些，朝向脸。') : t('脸由反射光照亮：在画面左侧、靠近镜头处放一块大白板或白布，低一些，朝向脸。'), t('白色地面、浅色窗帘或镜子也有同样作用。脸太暗时把反光板移近。')]
    : light.even || light.stops < 1.5
      ? [t('明暗两侧几乎一样亮：在主光对面、离脸不到 1 米处放白色反光板，或加一盏较弱的灯。'), ...(isAiry(light) ? [t('整个房间都要亮：在镜头后方把一盏强灯打向白色天花板或白墙，让光反射回来。')] : [])]
      : light.stops < 3.2
        ? [t('暗侧大约暗 {stops} 档：在主光对面 1.5-2 米处放白色反光板，移近变亮，移远变暗。', { stops: light.stops.toFixed(1) })]
        : [t('暗侧几乎全黑：不要补光，在主光对面放黑布或黑板，挡住墙面的反射。')]

  const back = bounced
    ? []
    : light.back === 'none'
      ? [t('头发上没有来自身后的亮边：关掉身后的灯，不要让人物背对窗户。')]
      : light.back === 'both'
        ? [t('头发两侧都有亮边：在人物身后左右各放一盏灯，略高于头，不要照进镜头。')]
        : (light.back === 'right') === (side > 0) && deg >= 60
          ? [t('主光同时勾出头发边缘：把它再往人物身后移一点，亮边会更明显。')]
          : light.back === 'right'
            ? [t('头发右侧有亮边：在人物右后方约 140° 处放一盏小灯或利用窗户，略高于头，不要照进镜头。')]
            : [t('头发左侧有亮边：在人物左后方约 140° 处放一盏小灯或利用窗户，略高于头，不要照进镜头。')]

  const backdrop = light.backdrop === 'bright'
    ? [bounced && window ? t('明亮的背景来自窗户：把窗户拍进画面，允许它过曝。') : t('背景比人物亮：单独照亮背景，或选靠窗的白墙。')]
    : light.backdrop === 'dark'
      ? [t('背景比人物暗：人物离墙 2 米以上，别让主光照到墙上。')]
      : [t('背景与人物亮度相近：人物离墙约 1-1.5 米。')]

  const camera = [
    light.face === undefined
      ? t('对脸测光，而不是对背景测光。')
      : Math.abs(light.face) < 0.25
        ? t('对脸测光，按测光值拍摄。')
      : light.face >= 0
        ? t('对脸测光，再加 {ev} 档，使皮肤与这张照片一样亮。', { ev: light.face.toFixed(1) })
        : t('对脸测光，再减 {ev} 档，使皮肤与这张照片一样暗。', { ev: Math.abs(light.face).toFixed(1) }),
    light.mixed
      ? t('冷光与暖光同时存在：白平衡按照脸的光设定，让另一种颜色留在背景里。')
      : window ? t('白平衡设为日光（约 5500 K），关掉室内的黄色灯。') : t('白平衡按灯的色温设定：闪光灯约 5500 K，家用灯约 3000 K。'),
  ]

  return [
    { title: t('主光位置'), text: main },
    { title: light.hard ? t('硬光') : t('柔光'), text: quality },
    { title: t('补光'), text: fill },
    ...(back.length ? [{ title: t('轮廓光'), text: back }] : []),
    { title: t('背景的亮度'), text: backdrop },
    { title: t('相机设置'), text: camera },
  ]
}

const turned = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

/** What an edit cannot change, so it needs another shot. */
export function lightDifferences(goal: LightReading, mine: LightReading): string[] {
  const list: string[] = []
  const [a, b] = [mainSide(goal), mainSide(mine)]
  if (turned(a, b) > 35) {
    const deg = Math.round(Math.abs(a) / 5) * 5
    list.push(deg < 15 ? t('光的方向不同：你的照片需要来自镜头方向的光。') : a > 0 ? t('光的方向不同：应来自画面右侧，与镜头约成 {deg}°。转动人物，或移动灯。', { deg }) : t('光的方向不同：应来自画面左侧，与镜头约成 {deg}°。转动人物，或移动灯。', { deg }))
  } else if (Math.abs(goal.height - mine.height) > 25 && !isBounced(goal)) list.push(goal.height > mine.height ? t('光太低：把灯升高，或让人物坐低。') : t('光太高：把灯降低，或让人物抬头。'))
  if (goal.hard !== mine.hard) list.push(goal.hard ? t('你的光太柔：需要直射阳光或不加柔光箱的小灯。') : t('你的光太硬：加纱帘或柔光箱，或躲开直射阳光。'))
  if (goal.back !== 'none' && mine.back === 'none') list.push(t('缺少来自身后的光：让窗户或一盏灯位于人物身后。'))
  if (goal.back === 'none' && mine.back !== 'none') list.push(t('你的照片有来自身后的光，参考照片没有。'))
  if (goal.stops - mine.stops > 1.2) list.push(t('你的脸部光线太平：去掉反光板，或用黑布挡住对面的反射。'))
  if (mine.stops - goal.stops > 1.2) list.push(t('你的脸部暗侧太暗：在暗侧加一块白色反光板。'))
  // The model wavers between neighbors, so only the clear difference counts.
  if (goal.backdrop === 'bright' && mine.backdrop === 'dark') list.push(t('背景应更亮：靠近窗户，或单独照亮背景。'))
  if (goal.backdrop === 'dark' && mine.backdrop === 'bright') list.push(t('背景应更暗：人物离墙远一些，别让光照到墙上。'))
  return list
}
