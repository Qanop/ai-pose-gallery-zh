// Scenes taken from photos: the same studio or place without the people, to shoot a whole pose group there.
import { type GenerationJob, proposalConfig, type SceneItem, type SourcePhoto, subjectRecipe } from '@/lib/photoshoot'
import { fillSlots, type PromptFamily, promptFamily } from '@/lib/shotPrompt'
import type { ApiConfig } from '@/types/gallery'

export type Cleanup = 'lights' | 'clutter' | 'text'

export interface ScenePhoto extends SourcePhoto {
  /** What goes away together with the people. Missing in older photos, which only had keepLights. */
  cleanup?: Cleanup[]
  keepLights?: boolean
}

export const SCENE_NOTE_SLOT = '{scene}'
export const LIGHTS_SLOT = '{lights}'

const LIGHTS_TEXT: Record<'keep' | 'remove', Record<PromptFamily, string>> = {
  keep: {
    flux: 'Lamps, softboxes, tripods and backdrops stay exactly where they are.',
    default: '灯具、柔光箱、支架与背景布保持原位',
  },
  remove: {
    flux: 'Also remove all lamps on stands, softboxes, tripods, cameras and cables.',
    default: '同时移除支架灯、柔光箱、三脚架、相机与线缆',
  },
}

const TEMPLATES: Record<PromptFamily, string> = {
  flux: [
    'Show the place of image 1 completely empty, as a photo of the location before anyone arrived.',
    'Remove every person, together with their shadows and reflections.',
    LIGHTS_SLOT,
    'Fill the gaps with the wall, floor and background that continue behind them.',
    'Everything else stays exactly the same: architecture, furniture, plants, materials, colors, light and time of day, same camera angle and framing.',
    `About the place: ${SCENE_NOTE_SLOT}.`,
    'No people, no text, logo or watermark.',
  ].join('\n'),
  default: [
    '请把照片中的地点还原为空无一人的场景。图1与图2是同一张照片。',
    '• 移除所有人物，以及他们的影子与倒影，用后面延续的墙面、地面与背景补全空缺。',
    `• 照明设备：${LIGHTS_SLOT}。`,
    '• 其余一切保持不变：建筑、家具、植物、材质、颜色、光线与时间、镜头角度和取景范围。',
    `• 场景说明：${SCENE_NOTE_SLOT}`,
    '只输出一张图，不要人物、文字、标志或水印。',
  ].join('\n'),
}

const CLEANUP_TEXT: Record<Exclude<Cleanup, 'lights'>, Record<PromptFamily, string>> = {
  clutter: {
    flux: 'Also remove clutter: bags, boxes, bottles, cups, papers, clothes, trash and other small loose things.',
    default: '同时移除杂物：包、箱子、瓶子、杯子、纸张、衣物、垃圾等零散小件',
  },
  text: {
    flux: 'Also remove signs, stickers, posters with writing, logos and watermarks, and continue the surface behind them.',
    default: '同时移除招牌、贴纸、带文字的海报、标志与水印，并补全其后的表面',
  },
}

const KEEP_TEXT: Record<PromptFamily, string> = {
  // Naming kinds of furniture makes FLUX.2 add them where there are none.
  flux: 'All furniture that image 1 shows stays exactly where it is, complete. Add no new objects: where the person was, there is only empty floor and wall.',
  default: '图中已有的家具全部留在原位；不要添加任何新物品，人物原来的位置只有空的地面与墙面',
}

export const cleanupOf = (photo: ScenePhoto): Cleanup[] => photo.cleanup ?? (photo.keepLights ? [] : ['lights'])

function cleanupText(photo: ScenePhoto, family: PromptFamily): string {
  const wanted = cleanupOf(photo)
  return [
    LIGHTS_TEXT[wanted.includes('lights') ? 'remove' : 'keep'][family],
    ...(['clutter', 'text'] as const).filter((kind) => wanted.includes(kind)).map((kind) => CLEANUP_TEXT[kind][family]),
    ...(wanted.length ? [KEEP_TEXT[family]] : []),
  ].join(family === 'flux' ? '\n' : '；')
}

export const sceneTemplate = (family: PromptFamily) => TEMPLATES[family]

export function sceneJobs(photo: ScenePhoto, count: number, config: ApiConfig, template?: string): GenerationJob[] {
  const family = promptFamily(config)
  const prompt = fillSlots(template ?? sceneTemplate(family), { [SCENE_NOTE_SLOT]: photo.hint ?? '', [LIGHTS_SLOT]: cleanupText(photo, family) })
  return Array.from({ length: count }, () => ({
    label: photo.name,
    // The other services need two images; a second place next to it would mix both.
    recipe: subjectRecipe(photo.url, family === 'flux' ? undefined : photo.url),
    prompt,
    config: proposalConfig(config, photo.aspect),
    target: { kind: 'scene', photoId: photo.id },
  }))
}

export const newScene = (id: string, name: string, url: string, words = ''): SceneItem => ({ id, name, url, ...(words.trim() && { words: words.trim() }) })
