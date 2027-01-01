// Pure photoshoot logic: pose groups, burst jobs and photo-to-mannequin proposals. No network, no storage.
import type { Joints, Look } from '@/lib/bodyFigure'
import { closeUpPrompt, type Framing, isCloseUp } from '@/lib/framing'
import { validateReferenceCombinations, workflowIdentity } from '@/lib/comfyWorkflowParameters'
import { type LightReading, type LightSetup, lightWords } from '@/lib/lightSetup'
import { blendPrompt, WHITE_ROOM } from '@/lib/roomShot'
import type { RoomSpace, Spot } from '@/lib/room'
import type { Angle } from '@/lib/poseAngles'
import { isTurned, type PoseView } from '@/lib/poseView'
import { poseTitle } from '@/lib/poseDescription'
import { sitsAtTable } from '@/lib/poseWords'
import { poseHasDepth } from '@/lib/recipeImages'
import { canBeAdult, hasOutfitImage, fillShotPrompt, fillSlots, type ModelAge, pictureOf, POSE_SLOT, poseFirstConfig, type PromptFamily, promptFamily, isOldTwoStep, SCENE_NODE, scenePictureText, shotPromptTemplate, takesScenePicture, withLightLine, withoutLightWords } from '@/lib/shotPrompt'
import { comfyPresetParams, effectiveRecipe, FLUX2_KLEIN_SINGLE_IMAGE, parseComfyWorkflowNodes } from '@/services/aiShared'
import type { ApiConfig, CharacterCardItem, ImageProviderId, PoseItem, RecipeState } from '@/types/gallery'

/** A studio or location without people. */
export interface SceneItem {
  id: string
  name: string
  url: string
  /** What the prompt says about it. */
  words?: string
  /** Measured space. With it, people get the size they would have in this place. */
  space?: RoomSpace
}

/** The group keeps its light after the setup was deleted. */
export interface SetLight { id: string; name: string; reading: LightReading }

export interface PoseSet {
  id: string
  name: string
  /** Shared by every shot of the group so the set looks like one session. */
  scene: string
  /** Every shot of the group is taken here. Missing means a plain studio background, or what `scene` says. */
  sceneImage?: SceneItem
  /** Where people stand in the measured scene. Missing means the best free spot for each pose. */
  spot?: Spot
  /** False leaves the size of people in a measured scene to the image model. */
  realSize?: boolean
  /** A light setup for every shot. Missing leaves the light to the place and the style. */
  light?: SetLight
  shotsPerPose: number
  /** FLUX.2 only: 'adult' (default) sends the poses with the proportions of an adult, 'drawing' as they are drawn. */
  body?: 'adult' | 'drawing'
  /** Missing means young. Only library portraits follow it. */
  age?: ModelAge
  /** Edited prompt templates. Missing means the automatic one, which follows the model and outfit. */
  prompts?: Partial<Record<PromptFamily, string>>
  poses: PoseItem[]
}

/** The image itself is stored separately under shotImageKey(id). */
export interface Shot {
  id: string
  setId: string
  poseId: string
  poseName: string
  createdAt: number
  provider: ImageProviderId
  model: string
  prompt: string
  /** Which image order the prompt was written for. */
  family?: PromptFamily
  look?: ShotLook
  /** The scene picture it was made with. */
  place?: { id: string; name: string }
  /** Not opened yet; also ends when the next images are started. */
  isNew?: boolean
  favorite?: boolean
  /** The shot this one was made to fix. */
  fixOf?: string
  /** Went through the second pass that sharpens details. */
  repaired?: boolean
}

/** The outfit or character card a shot was made with. The name is kept, because the item can be deleted later. */
export interface ShotLook {
  kind: 'costume' | 'character'
  id: string
  name: string
}

export interface PhotoshootState {
  sets: PoseSet[]
  activeId: string | null
  shots: Shot[]
}

export type PhotoAspect = 'portrait' | 'landscape' | 'square'

export interface Proposal {
  id: string
  url: string
  /** Already added to a pose group, or saved as an outfit. */
  added?: boolean
  /** The depth map of a pose that was drawn from a 3D body. */
  depth?: string
  /** Joints of a figure that is drawn instead of the 3D body. */
  figure?: Joints
}

/** An uploaded picture and what was extracted from it. */
export interface SourcePhoto {
  id: string
  name: string
  url: string
  aspect: PhotoAspect
  /** The pose or outfit in words. Names the result, guides the proposals and goes into the prompt of every shot. */
  hint?: string
  proposals: Proposal[]
}

export interface PosePhoto extends SourcePhoto {
  /** Where the camera stood; front when missing. */
  angle?: Angle
  /** The legs end at the edge of the photo, so a 3D body would invent them. */
  cut?: boolean
  /** The person does not look into the camera. */
  away?: boolean
  /** Where the person looks, chosen by hand. */
  look?: Look
  /** The description as it was written automatically; measured words may only replace this one. */
  auto?: string
  /** Directions seen from the camera of the photo, measured on the 3D body. Wrong for every other angle. */
  sides?: string
}

/** Everything known about the pose, for pictures from the camera of the photo. */
export const photoPoseText = ({ hint = '', sides = '' }: PosePhoto) => [hint.trim(), sides].filter(Boolean).join(/[\u4e00-\u9fff]/.test(hint || sides) ? '，' : ', ')

/** Where a finished image goes. Stored with the active task, so a resumed task still finds its place. */
export type JobTarget =
  | { kind: 'shot'; setId: string; poseId: string; family?: PromptFamily; prompt?: string; look?: ShotLook; place?: Shot['place']; fixOf?: string }
  | { kind: 'proposal'; photoId: string }
  | { kind: 'outfit'; photoId: string }
  | { kind: 'scene'; photoId: string }
  | { kind: 'angle'; poseId: string; angle: Angle }
  | { kind: 'depth'; setId: string; poseId: string }

export interface GenerationJob {
  label: string
  recipe: RecipeState
  prompt: string
  /** Captured when the job is queued; later setting changes do not affect it. */
  config: ApiConfig
  target: JobTarget
}

export const EMPTY_PHOTOSHOOT: PhotoshootState = { sets: [], activeId: null, shots: [] }
export const FIRST_PROPOSALS = 3
export const MORE_PROPOSALS = [1, 3] as const
export const SHOTS_PER_POSE = [1, 2, 3, 4] as const
export const CUSTOM_POSE_SYSTEM = '照片重建'

export const shotImageKey = (id: string) => `pose_atlas_photoshoot_shot_${id}`

export function activeSet(state: PhotoshootState): PoseSet | null {
  return state.sets.find((set) => set.id === state.activeId) ?? state.sets[0] ?? null
}

export function createSet(state: PhotoshootState, id: string, name: string): PhotoshootState {
  return { ...state, sets: [...state.sets, { id, name, scene: '', shotsPerPose: 1, poses: [] }], activeId: id }
}

export function patchSet(state: PhotoshootState, id: string, patch: Partial<Omit<PoseSet, 'id'>>): PhotoshootState {
  return { ...state, sets: state.sets.map((set) => (set.id === id ? { ...set, ...patch } : set)) }
}

export function removeSet(state: PhotoshootState, id: string): PhotoshootState {
  const sets = state.sets.filter((set) => set.id !== id)
  return {
    sets,
    activeId: state.activeId === id ? (sets[0]?.id ?? null) : state.activeId,
    shots: state.shots.filter((shot) => shot.setId !== id),
  }
}

export function addPoses(state: PhotoshootState, id: string, poses: PoseItem[]): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  if (!set) return state
  const known = new Set(set.poses.map((pose) => pose.id))
  return patchSet(state, id, { poses: [...set.poses, ...poses.filter((pose) => !known.has(pose.id))] })
}

export function removePose(state: PhotoshootState, id: string, poseId: string): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  return set ? patchSet(state, id, { poses: set.poses.filter((pose) => pose.id !== poseId) }) : state
}

export function patchPose(state: PhotoshootState, id: string, poseId: string, patch: Partial<PoseItem>): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  return set ? patchSet(state, id, { poses: set.poses.map((pose) => (pose.id === poseId ? { ...pose, ...patch } : pose)) }) : state
}

export function movePose(state: PhotoshootState, id: string, poseId: string, step: -1 | 1): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  const from = set?.poses.findIndex((pose) => pose.id === poseId) ?? -1
  if (!set || from < 0 || from + step < 0 || from + step >= set.poses.length) return state
  const poses = [...set.poses]
  ;[poses[from], poses[from + step]] = [poses[from + step], poses[from]]
  return patchSet(state, id, { poses })
}

/** Poses without a depth map stay on the mannequin. */
export function setAllFraming(state: PhotoshootState, id: string, framing?: Framing): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  return set ? patchSet(state, id, { poses: set.poses.map((pose) => ({ ...pose, framing })) }) : state
}

/** The small picture belongs to one pose, so the others get theirs when they are opened. */
export function setAllViews(state: PhotoshootState, id: string, view?: PoseView): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  return set ? patchSet(state, id, { poses: set.poses.map((pose) => ({ ...pose, view: view && (pose.view?.turn === view.turn && pose.view.rise === view.rise ? pose.view : { turn: view.turn, rise: view.rise }) })) }) : state
}

export function setAllDepth(state: PhotoshootState, id: string, useDepth: boolean): PhotoshootState {
  const set = state.sets.find((item) => item.id === id)
  return set ? patchSet(state, id, { poses: set.poses.map((pose) => ({ ...pose, useDepth: useDepth && poseHasDepth(pose) })) }) : state
}

export interface BurstBlocker {
  kind: 'reference' | 'key' | 'message'
  text: string
}

/** Everything that would make each request of the burst fail; checked before the first one is sent. */
export function burstBlockers(recipe: RecipeState, config: ApiConfig): BurstBlocker[] {
  const provider = config.activeProvider
  const active = effectiveRecipe(recipe)
  const isCharacter = recipe.mode === 'character'
  const blockers: BurstBlocker[] = []
  if (provider !== 'comfyui' && !config.providers[provider].apiKey.trim()) blockers.push({ kind: 'key', text: 'API Key' })
  if (isCharacter ? !active.character : !active.portrait) blockers.push({ kind: 'reference', text: isCharacter ? '角色卡' : '人像' })
  if (provider === 'pixai') {
    if (!isCharacter && !active.costume) blockers.push({ kind: 'reference', text: '服装' })
    if (active.extraImages?.length) blockers.push({ kind: 'message', text: '[PixAI] 最多支持三图，请先移除附加参考图' })
  }
  if (provider === 'comfyui') {
    const cp = config.comfyuiParams
    const nodes = parseComfyWorkflowNodes(cp.workflowJson).imageNodes
    const needsCostume = nodes.some((node) => node.id === cp.costumeNodeId && node.emptyValue === undefined)
    if (needsCostume && !active.costume) blockers.push({ kind: 'reference', text: '服装' })
    const workflowImages = active.workflowImagesIdentity === workflowIdentity(cp.workflowJson) ? active.workflowImages || {} : {}
    const selected = [active.character || active.portrait ? cp.portraitNodeId : '', active.costume ? cp.costumeNodeId : '', cp.poseNodeId, ...Object.keys(workflowImages)]
      .filter((id) => id && id !== 'none')
    const combination = blockers.length ? null : validateReferenceCombinations(cp.workflowJson, selected)
    if (combination) blockers.push({ kind: 'message', text: combination })
  }
  return blockers
}

function shotLook(recipe: RecipeState): ShotLook | undefined {
  const { character, costume } = effectiveRecipe(recipe)
  if (character) return { kind: 'character', id: character.id, name: character.姓名 }
  return costume ? { kind: 'costume', id: costume.id, name: costume.服装名称 } : undefined
}

export function removeShots(state: PhotoshootState, ids: string[]): PhotoshootState {
  const gone = new Set(ids)
  return { ...state, shots: state.shots.filter((shot) => !gone.has(shot.id)) }
}

export function toggleFavorite(state: PhotoshootState, id: string): PhotoshootState {
  return { ...state, shots: state.shots.map((shot) => (shot.id === id ? { ...shot, favorite: shot.favorite ? undefined : true } : shot)) }
}

/** What a shot is compared with: the one it fixes, or else the one made before it in the same pose. */
export function earlierShot(shots: Shot[], shot: Shot): Shot | undefined {
  return shots.find((item) => item.id === shot.fixOf)
    ?? shots.filter((item) => item.poseId === shot.poseId && item.createdAt < shot.createdAt).sort((a, b) => b.createdAt - a.createdAt)[0]
}

/** A second repair on top of the first only makes skin and fabric hard. */
export const canRepair = (shots: Shot[], shot: Shot): boolean => !shot.repaired && !shots.some((item) => item.repaired && item.fixOf === shot.id)

/** The sharper version of a shot; it stays a favorite and belongs to the same pose. */
export const repairedShot = (shot: Shot, id: string, createdAt: number): Shot => ({ ...shot, id, createdAt, fixOf: shot.id, repaired: true, isNew: true })

/** Names that sort like the gallery and work on every system. */
export function shotFileNames(names: string[], extensions: string[]): string[] {
  const digits = String(names.length).length
  return names.map((name, i) => {
    const clean = name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
    return `${String(i + 1).padStart(digits, '0')}${clean && ` ${clean}`}.${extensions[i]}`
  })
}

/** `ids` limits it to some shots of the group. Returns the same state when nothing changes, so nothing is saved. */
export function markSeen(state: PhotoshootState, setId: string, ids?: string[]): PhotoshootState {
  const applies = (shot: Shot) => shot.isNew && shot.setId === setId && (!ids || ids.includes(shot.id))
  return state.shots.some(applies) ? { ...state, shots: state.shots.map((shot) => (applies(shot) ? { ...shot, isNew: undefined } : shot)) } : state
}

/** A setup is usable in a group once its light is known. */
export const groupLight = ({ id, name, reading }: LightSetup): SetLight | undefined => reading && { id, name, reading }

/** The scene picture, when the service can use one. */
const scenePicture = (config: ApiConfig, set?: PoseSet | null) => (set?.sceneImage && takesScenePicture(config) ? set.sceneImage : undefined)

/**
 * The measured scene a pose is placed in before the image model sees it. Only one person can be read from a pose picture.
 */
export function poseRoom(config: ApiConfig, set: PoseSet | null | undefined, pose: PoseItem): PoseItem['room'] {
  const scene = scenePicture(config, set)
  if (!scene?.space || set?.realSize === false || promptFamily(config) !== 'flux') return undefined
  if (pose.id.startsWith('pair')) return undefined
  return {
    id: scene.id, url: scene.url, space: scene.space, ...(set?.spot && { spot: set.spot }), ...(set?.light && { light: set.light.reading }),
    blend: blendPrompt(pictureOf(config), { words: set?.scene?.trim(), light: set?.light && lightWords(set.light.reading, 'en', true), dark: set?.light?.reading.backdrop === 'dark', table: sitsAtTable(pose.id), framing: pose.framing }) }
}
/** Pairs aside, all poses of a group are in the measured scene or none. */
const inRoom = (config: ApiConfig, set?: PoseSet | null) => Boolean(poseRoom(config, set, { id: '' } as PoseItem))

/** Other services than FLUX.2 take the scene as one more reference. */
function withScene(recipe: RecipeState, config: ApiConfig, set?: PoseSet | null): RecipeState {
  const scene = scenePicture(config, set)
  if (!scene || promptFamily(config) === 'flux') return recipe
  return { ...recipe, extraImages: [...(recipe.extraImages ?? []), { id: scene.id, name: '场景', url: scene.url }] }
}

/** The automatic prompt of a group, before the slots are filled. */
export function groupTemplate(recipe: RecipeState, config: ApiConfig, set?: PoseSet | null, framing?: Framing): string {
  return shotPromptTemplate(withScene(recipe, config, set), config, { adult: set?.body !== 'drawing', place: Boolean(scenePicture(config, set)) && !inRoom(config, set), age: set?.age, framing, light: Boolean(set?.light) })
}

/** The plain studio in the brightness of the light setup. */
const PLAIN_STUDIO = { bright: 'plain white studio background', middle: 'plain light gray studio background', dark: 'plain dark gray studio background' }

function fillGroupPrompt(template: string, recipe: RecipeState, config: ApiConfig, set: PoseSet, pose: PoseItem): string {
  const family = promptFamily(config)
  const light = set.light?.reading
  const room = Boolean(poseRoom(config, set, pose)), picture = scenePicture(config, set)
  const about = light ? withoutLightWords(set.sceneImage?.words ?? '') : set.sceneImage?.words ?? ''
  const words = [about, set.scene].map((text) => text?.trim()).filter(Boolean).join(family === 'flux' ? ', ' : '，')
  // The scene follows the outfit.
  const number = hasOutfitImage(recipe, config) ? 4 : 3
  const place = room
    ? WHITE_ROOM
    : picture
      ? scenePictureText(family, number, words, Boolean(light))
      : words || (light && family === 'flux' ? PLAIN_STUDIO[light.backdrop] : '')
  // The light belongs to the place, so it comes with the place.
  return fillShotPrompt(template, pose, place, family, light && !room ? lightWords(light, family === 'flux' ? 'en' : 'zh', Boolean(picture)) : undefined)
}

/** `prompt` replaces the group's prompt for this shot only; `fixOf` is the shot it should improve. */
export function shotJob(recipe: RecipeState, config: ApiConfig, set: PoseSet, chosen: PoseItem, prompt?: string, fixOf?: string): GenerationJob {
  // Other services get the picture of the pose as it is, and words about another view would contradict it.
  const pose = config.activeProvider === 'comfyui' ? chosen : { ...chosen, view: undefined }
  const family = promptFamily(config)
  // An own prompt may contain slots too, for example when it was copied from the group.
  const full = prompt === undefined || isOldTwoStep(prompt) ? groupShotPrompt(recipe, config, set, pose) : fillGroupPrompt(prompt, recipe, config, set, pose)
  const look = shotLook(recipe)
  const scene = scenePicture(config, set)
  const room = poseRoom(config, set, pose)
  const ordered = poseFirstConfig(config, { characterSheet: Boolean(effectiveRecipe(recipe).character), outfit: hasOutfitImage(recipe, config), scene: scene !== undefined && !room, closeUp: isCloseUp(pose.framing) && !room ? closeUpPrompt(pose.framing!, pictureOf(config)) : undefined })
  return {
    label: pose.姿势名称,
    recipe: {
      ...withScene(recipe, config, set),
      pose: { ...pose, adultBody: canBeAdult(config) && set.body !== 'drawing' && !pose.fromBody && !isTurned(pose) && !room, ...(room && { room }) },
      ...(scene && !room && family === 'flux' && {
        workflowImages: { [SCENE_NODE]: { id: scene.id, name: scene.name, url: scene.url } },
        workflowImagesIdentity: workflowIdentity(ordered.comfyuiParams.workflowJson),
      }),
    },
    prompt: full,
    config: ordered,
    target: {
      kind: 'shot', setId: set.id, poseId: pose.id, family, ...(look && { look }), ...(scene && { place: { id: scene.id, name: scene.name } }),
      ...(fixOf && { fixOf }),
    },
  }
}

/** The prompt the user wrote for this group. */
export function ownPrompt(set: PoseSet | null | undefined, family: PromptFamily): string | undefined {
  const own = set?.prompts?.[family]
  return own !== undefined && isOldTwoStep(own) ? undefined : own
}

export function groupShotPrompt(recipe: RecipeState, config: ApiConfig, set: PoseSet, pose: PoseItem): string {
  const family = promptFamily(config)
  const template = ownPrompt(set, family) ?? groupTemplate(recipe, config, set, pose.framing)
  return fillGroupPrompt(set.light ? withLightLine(template, family) : template, recipe, config, set, pose)
}

/** A prompt fits another shot only with the same image order and the same scene picture. */
export const promptStillFits = (shot: Shot, config: ApiConfig, set: PoseSet) =>
  shot.family === promptFamily(config) && !isOldTwoStep(shot.prompt) && shot.place?.id === scenePicture(config, set)?.id

/** One job per shot, pose after pose. `onlyMissing` leaves out shots that already exist, to continue a stopped burst. */
export function burstJobs(params: { recipe: RecipeState; config: ApiConfig; set: PoseSet; poses?: PoseItem[]; shots?: Shot[]; onlyMissing?: boolean; perPose?: number }): GenerationJob[] {
  const { recipe, config, set, poses = set.poses, shots = [], onlyMissing = false, perPose = set.shotsPerPose } = params
  return poses.flatMap((pose) => {
    const done = onlyMissing ? shots.filter((shot) => shot.setId === set.id && shot.poseId === pose.id).length : 0
    return Array.from({ length: Math.max(0, perPose - done) }, () => shotJob(recipe, config, set, pose))
  })
}

// ---------------------------------------------------------------------------
// Photo -> mannequin proposals -> depth map
// ---------------------------------------------------------------------------

/** Library images that show the expected drawing style; their pose must be ignored. */
export const MANNEQUIN_STYLE_IMAGE = 'img/full_single_P018_front.png'
export const DEPTH_STYLE_IMAGE = 'img/depth/full_single_P018_front.webp'

/** Every proposal copies the same photo, but double-checks a different part, so the nine do not share one mistake. */
export const PROPOSAL_FOCUS = [
  '整体轮廓与身体各部分的比例',
  '双臂的位置与手肘弯曲角度',
  '双腿的位置与膝盖弯曲角度',
  '躯干的倾斜、扭转以及肩线与胯线的角度',
  '头部朝向、低头或仰头的程度与颈部角度',
  '重心位置以及手脚与地面或支撑物的接触点',
  '双手的位置、朝向与手势',
  '镜头高度、拍摄角度与肢体的透视缩短',
  '取景范围以及人物在画面中的位置和大小',
] as const

export const FOCUS_SLOT = '{focus}'

const MANNEQUIN_TEMPLATE = [
  '请把图2照片中人物的姿势重建为一张姿势参考白模图。',
  '• 画风：图1只提供画风，即纯白背景、干净的黑色线稿、带球形关节、没有五官的人体模型。不要采用图1的姿势和镜头角度。',
  '• 姿势：严格复刻图2，四肢位置、关节角度、躯干倾斜与扭转、头部朝向、重心、镜头高度、拍摄角度和取景范围都与照片一致，左右方向不要镜像。照片中被画面裁切的部分保持裁切。',
  '• 忽略图2人物的身份、五官、发型、服装、道具与背景；人数与照片一致，模型表面光滑、没有细节。',
  `• 本次重点核对：${FOCUS_SLOT}。`,
  `• 姿势补充说明（以此为准）：${POSE_SLOT}`,
  '只输出一张图，不要网格、文字、阴影或水印。',
].join('\n')

export function buildDepthPrompt(): string {
  return [
    '请把图2的人体模型转换为一张灰阶深度图。',
    '• 画风：图1只提供深度图的画风，即离镜头越近越亮、越远越暗，明暗平滑过渡，背景为深灰到黑色。不要采用图1的姿势。',
    '• 图2人体模型的轮廓、姿势、位置和大小必须逐像素对齐，不要移动、缩放、裁切或镜像。',
    '只输出灰阶深度图，不要线稿、颜色、文字或水印。',
  ].join('\n')
}

/**
 * FLUX.2 klein gets the photo alone: with a style image next to it, it copies the pose of the style image.
 * It also follows the English wording more closely (no face, hair or clothes left over).
 */
export const FLUX_PROPOSAL_FOCUS = [
  '',
  'Check both arms: the angles of the shoulders, elbows and wrists.',
  'Both hands are behind the back, hidden by the body.',
  'Check both legs: which leg is in front, how far each knee bends, whether legs or ankles cross.',
  'Check the torso: how it leans and twists, and the tilt of the shoulder and hip lines.',
  'Check the head: which way it turns and how far it tilts.',
  'Check the balance: which foot carries the weight and what touches the ground.',
  'Check both hands: where they are and what they do.',
  'Check the camera: its height and angle, the foreshortening and where the body sits in the frame.',
] as const

const FLUX_MANNEQUIN_TEMPLATE = [
  'Convert this photo into a clean black line drawing of a faceless jointed artist mannequin on a pure white background.',
  'Keep exactly the same pose, limb positions, hand positions, head tilt, camera angle and framing.',
  `About the pose: ${POSE_SLOT}.`,
  FOCUS_SLOT,
  'The mannequin has a smooth blank head without face or hair, ball joints at shoulders, elbows, wrists, knees and ankles, and a smooth featureless bare plastic body.',
  'Remove the hair, clothes, skirt, socks, shoes, floor and room. No shading, no text.',
].join('\n')

export const mannequinTemplate = (family: PromptFamily) => (family === 'flux' ? FLUX_MANNEQUIN_TEMPLATE : MANNEQUIN_TEMPLATE)

function mannequinPrompt(template: string, family: PromptFamily, index: number, hint = ''): string {
  const list: readonly string[] = family === 'flux' ? FLUX_PROPOSAL_FOCUS : PROPOSAL_FOCUS
  const focus = index % list.length
  // With a description, the guess about hidden hands would only contradict it.
  const text = family === 'flux' && focus === 2 && hint.trim() ? '' : list[focus]
  return fillSlots(template, { [POSE_SLOT]: hint, [FOCUS_SLOT]: text })
}

export const FLUX_DEPTH_PROMPT = 'Turn this line drawing into a smooth gray clay 3D sculpture of the same mannequin, one single uniform light gray material everywhere, softly lit from the camera, black background. Then show it as a z-depth pass: near is brighter, far is darker. Same pose, silhouette, position and framing. No lines, no text.'

export function photoAspect(width: number, height: number): PhotoAspect {
  const ratio = width / height
  if (ratio > 1.12) return 'landscape'
  return ratio < 0.89 ? 'portrait' : 'square'
}

/** Pose references need a matching frame and little detail, so they use the small, cheaper sizes. */
export function proposalConfig(config: ApiConfig, aspect: PhotoAspect): ApiConfig {
  const pick = <T,>(portrait: T, landscape: T, square: T): T => ({ portrait, landscape, square })[aspect]
  const comfy = promptFamily(config) === 'flux'
    ? { workflowPreset: 'custom' as const, workflowJson: JSON.stringify(FLUX2_KLEIN_SINGLE_IMAGE.workflow), ...FLUX2_KLEIN_SINGLE_IMAGE.defaults }
    : comfyPresetParams('qwen2509_2img')
  const ratio = pick('3:4', '4:3', '1:1') as '3:4' | '4:3' | '1:1'
  return {
    ...config,
    sendStitchedSheet: false,
    gptParams: { ...config.gptParams, size: pick('768x1024', '1024x768', '1024x1024'), quality: config.gptParams.quality === 'low' ? 'low' : 'medium', background: 'auto' },
    geminiParams: { ...config.geminiParams, aspectRatio: ratio, imageSize: '1K' },
    qwenParams: { ...config.qwenParams, size: pick('1024*1536', '1664*928', '1328*1328'), promptExtend: false, n: 1 },
    doubaoParams: { ...config.doubaoParams, sequentialImageGeneration: 'disabled' },
    pixaiParams: { ...config.pixaiParams, aspectRatio: ratio, size: '1k' },
    comfyuiParams: {
      ...config.comfyuiParams,
      ...comfy,
      parameterOverrides: undefined,
      // Mannequins, outfits and scenes are copied from a photo; a style would change them.
      loras: undefined,
      encoders: undefined,
      randomizeSeed: true,
    },
  }
}

/** The subject alone, or two ordered references (style, subject). Character mode is the two-image path every provider supports. */
export function subjectRecipe(subject: string, style?: string): RecipeState {
  const pose: PoseItem = { id: 'pose-subject', source: 'upload', 体系: '', 姿势编号: '', 分类: '', 姿势名称: '', 角度: '', 缩略图: subject, 原图: subject, 检索: '' }
  if (!style) return { mode: 'mix', character: null, portrait: null, costume: null, pose, extraImages: [] }
  const character: CharacterCardItem = {
    id: 'pose-style', source: 'upload', 姓名: '', 性别: '', 年龄: '', 身高: '', 画风: '', 分类: '', 发型: '', 标题: '',
    标签: [], 穿搭摘要: '', 色卡: [], 宽: 900, 高: 1200, 字节数: 0, 缩略图: style, 原图: style, 检索: '',
  }
  return { mode: 'character', character, portrait: null, costume: null, pose, extraImages: [] }
}

/**
 * For photos that end above the feet. A line drawing leaves open which leg is in front, and the 3D body made from it
 * then kneels or stands; a shaded figure does not.
 */
const WHOLE_BODY_TEMPLATE = [
  'Replace the person in image 1 with a smooth matte light gray shop mannequin with a blank head, in exactly the same pose, seen from the same direction. The mannequin wears a plain gray long-sleeved top and plain gray leggings.',
  'The camera is further back, so the whole body from head to toes is in the picture with space around it.',
  'About the pose: {pose}.',
  'The legs continue naturally from the part that is visible. What carries the body in image 1 also carries the mannequin.',
  'Plain white background, soft shading, no hair, no costume, no furniture, no text.',
].join('\n')

/** `queued` is the number of proposals already on their way, so each one checks another part of the pose. */
export function proposalJobs(photo: PosePhoto, count: number, config: ApiConfig, queued = 0, template?: string): GenerationJob[] {
  const family = promptFamily(config)
  return Array.from({ length: count }, (_, i) => ({
    label: photo.name,
    recipe: subjectRecipe(photo.url, family === 'flux' ? undefined : MANNEQUIN_STYLE_IMAGE),
    // Continue through the focus list when more proposals are requested for the same photo.
    prompt: mannequinPrompt(template ?? (photo.cut && family === 'flux' ? WHOLE_BODY_TEMPLATE : mannequinTemplate(family)), family, photo.proposals.length + queued + i, photoPoseText(photo)),
    config: proposalConfig(config, photo.aspect),
    target: { kind: 'proposal', photoId: photo.id },
  }))
}

export function depthJob(setId: string, pose: PoseItem, aspect: PhotoAspect, config: ApiConfig): GenerationJob {
  const flux = promptFamily(config) === 'flux'
  return {
    label: pose.姿势名称,
    recipe: subjectRecipe(pose.原图, flux ? undefined : DEPTH_STYLE_IMAGE),
    prompt: flux ? FLUX_DEPTH_PROMPT : buildDepthPrompt(),
    config: proposalConfig(config, aspect),
    target: { kind: 'depth', setId, poseId: pose.id },
  }
}

/** Name and description of a photo pose always change together. */
export const describePose = (description: string, fallback: string) => ({ 姿势说明: description, 姿势名称: poseTitle(description, fallback) })

export function customPose(id: string, name: string, url: string, description = '', depth?: string, figure?: Joints): PoseItem {
  return {
    id, source: 'custom', 体系: CUSTOM_POSE_SYSTEM, 姿势编号: '', 分类: CUSTOM_POSE_SYSTEM, 姿势名称: name, 角度: '',
    缩略图: url, 原图: url, 检索: name, 姿势说明: description, useDepth: false, ...(depth && { 深度图: depth, fromBody: true }), ...(figure && { figure }),
  }
}
