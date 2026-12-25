// Pure photoshoot logic: pose groups, burst jobs and photo-to-mannequin proposals. No network, no storage.
import { validateReferenceCombinations, workflowIdentity } from '@/lib/comfyWorkflowParameters'
import { poseHasDepth } from '@/lib/recipeImages'
import { buildRecipePrompt, COMFYUI_WORKFLOW_TEMPLATES, effectiveRecipe, parseComfyWorkflowNodes } from '@/services/aiShared'
import type { ApiConfig, CharacterCardItem, ImageProviderId, PoseItem, RecipeState } from '@/types/gallery'

export interface PoseSet {
  id: string
  name: string
  /** Shared by every shot of the group so the set looks like one session. */
  scene: string
  shotsPerPose: number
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
}

export interface PhotoshootState {
  sets: PoseSet[]
  activeId: string | null
  shots: Shot[]
}

export type PhotoAspect = 'portrait' | 'landscape' | 'square'

export interface PoseProposal {
  id: string
  url: string
  /** Already added to a pose group. */
  added?: boolean
}

export interface PosePhoto {
  id: string
  name: string
  url: string
  aspect: PhotoAspect
  proposals: PoseProposal[]
}

/** Where a finished image goes. Stored with the active task, so a resumed task still finds its place. */
export type JobTarget =
  | { kind: 'shot'; setId: string; poseId: string }
  | { kind: 'proposal'; photoId: string }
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
export const PROPOSAL_COUNTS = [3, 6, 9] as const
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

export function buildShotPrompt(recipe: RecipeState, config: ApiConfig, scene: string): string {
  const workflowImages = config.activeProvider === 'comfyui' && recipe.workflowImagesIdentity === workflowIdentity(config.comfyuiParams.workflowJson)
    ? Object.values(recipe.workflowImages || {}) : []
  const lines = [
    buildRecipePrompt(recipe, config.stylePreset, workflowImages),
    '同组写真：本图是同一组写真中的一张。整组的人物身份、发型、妆容、服装与配饰必须完全一致，只改变姿势与镜头角度。',
  ]
  if (scene.trim()) lines.push(`拍摄场景：${scene.trim()}。整组使用同一场景、光线与色调。`)
  return lines.join('\n')
}

function shotJob(recipe: RecipeState, config: ApiConfig, set: PoseSet, pose: PoseItem): GenerationJob {
  const shotRecipe = { ...recipe, pose }
  return {
    label: pose.姿势名称,
    recipe: shotRecipe,
    prompt: buildShotPrompt(shotRecipe, config, set.scene),
    config,
    target: { kind: 'shot', setId: set.id, poseId: pose.id },
  }
}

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

export function buildMannequinPrompt(index: number): string {
  return [
    '请把图2照片中人物的姿势重建为一张姿势参考白模图。',
    '• 画风：图1只提供画风，即纯白背景、干净的黑色线稿、带球形关节、没有五官的人体模型。不要采用图1的姿势和镜头角度。',
    '• 姿势：严格复刻图2，四肢位置、关节角度、躯干倾斜与扭转、头部朝向、重心、镜头高度、拍摄角度和取景范围都与照片一致，左右方向不要镜像。照片中被画面裁切的部分保持裁切。',
    '• 忽略图2人物的身份、五官、发型、服装、道具与背景；人数与照片一致，模型表面光滑、没有细节。',
    `• 本次重点核对：${PROPOSAL_FOCUS[index % PROPOSAL_FOCUS.length]}。`,
    '只输出一张图，不要网格、文字、阴影或水印。',
  ].join('\n')
}

export function buildDepthPrompt(): string {
  return [
    '请把图2的人体模型转换为一张灰阶深度图。',
    '• 画风：图1只提供深度图的画风，即离镜头越近越亮、越远越暗，明暗平滑过渡，背景为深灰到黑色。不要采用图1的姿势。',
    '• 图2人体模型的轮廓、姿势、位置和大小必须逐像素对齐，不要移动、缩放、裁切或镜像。',
    '只输出灰阶深度图，不要线稿、颜色、文字或水印。',
  ].join('\n')
}

export function photoAspect(width: number, height: number): PhotoAspect {
  const ratio = width / height
  if (ratio > 1.12) return 'landscape'
  return ratio < 0.89 ? 'portrait' : 'square'
}

/** Pose references need a matching frame and little detail, so they use the small, cheaper sizes. */
export function proposalConfig(config: ApiConfig, aspect: PhotoAspect): ApiConfig {
  const pick = <T,>(portrait: T, landscape: T, square: T): T => ({ portrait, landscape, square })[aspect]
  const preset = COMFYUI_WORKFLOW_TEMPLATES.qwen2509_2img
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
      ...preset.defaults,
      workflowPreset: 'qwen2509_2img',
      workflowJson: JSON.stringify(preset.workflow),
      parameterOverrides: undefined,
      randomizeSeed: true,
    },
  }
}

/** Two ordered references (style, subject). Character mode is the two-image path every provider supports. */
function twoImageRecipe(style: string, subject: string): RecipeState {
  const character: CharacterCardItem = {
    id: 'pose-style', source: 'upload', 姓名: '', 性别: '', 年龄: '', 身高: '', 画风: '', 分类: '', 发型: '', 标题: '',
    标签: [], 穿搭摘要: '', 色卡: [], 宽: 900, 高: 1200, 字节数: 0, 缩略图: style, 原图: style, 检索: '',
  }
  const pose: PoseItem = { id: 'pose-subject', source: 'upload', 体系: '', 姿势编号: '', 分类: '', 姿势名称: '', 角度: '', 缩略图: subject, 原图: subject, 检索: '' }
  return { mode: 'character', character, portrait: null, costume: null, pose, extraImages: [] }
}

export function proposalJobs(photo: PosePhoto, count: number, config: ApiConfig): GenerationJob[] {
  return Array.from({ length: count }, (_, i) => ({
    label: photo.name,
    recipe: twoImageRecipe(MANNEQUIN_STYLE_IMAGE, photo.url),
    // Continue through the focus list when more proposals are requested for the same photo.
    prompt: buildMannequinPrompt(photo.proposals.length + i),
    config: proposalConfig(config, photo.aspect),
    target: { kind: 'proposal', photoId: photo.id },
  }))
}

export function depthJob(setId: string, pose: PoseItem, aspect: PhotoAspect, config: ApiConfig): GenerationJob {
  return {
    label: pose.姿势名称,
    recipe: twoImageRecipe(DEPTH_STYLE_IMAGE, pose.原图),
    prompt: buildDepthPrompt(),
    config: proposalConfig(config, aspect),
    target: { kind: 'depth', setId, poseId: pose.id },
  }
}

export function customPose(id: string, name: string, url: string): PoseItem {
  return {
    id, source: 'custom', 体系: CUSTOM_POSE_SYSTEM, 姿势编号: '', 分类: CUSTOM_POSE_SYSTEM, 姿势名称: name, 角度: '',
    缩略图: url, 原图: url, 检索: name, useDepth: false,
  }
}
