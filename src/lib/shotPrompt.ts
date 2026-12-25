// The prompt of a photoshoot: one editable template per group, filled in for every pose.
import { workflowIdentity } from '@/lib/comfyWorkflowParameters'
import { buildRecipePrompt, effectiveRecipe, PHOTO_STYLES, STYLE_PRESETS } from '@/services/aiShared'
import type { ApiConfig, PoseItem, RecipeState } from '@/types/gallery'

/** FLUX.2 gets the images in another order than the other services, so an edited prompt fits only one of them. */
export type PromptFamily = 'flux' | 'default'

export const POSE_SLOT = '{pose}'
export const SCENE_SLOT = '{scene}'

export const promptFamily = (config: ApiConfig): PromptFamily =>
  config.activeProvider === 'comfyui' && config.comfyuiParams.workflowPreset.startsWith('flux2klein') ? 'flux' : 'default'

function fluxTemplate(recipe: RecipeState, config: ApiConfig): string {
  const active = effectiveRecipe(recipe)
  const hair = active.portrait && active.portrait.source !== 'upload' && active.portrait.发型名称 !== '标准基础款' ? ` (${active.portrait.标题})` : ''
  const outfit = active.costume && config.comfyuiParams.costumeNodeId !== 'none' ? active.costume : null
  const outfitName = outfit && outfit.source !== 'upload' ? ` (${outfit.服装名称})` : ''
  const style = (STYLE_PRESETS[config.stylePreset] ?? STYLE_PRESETS.realistic).prompt
  return [
    `Turn the mannequin in image 1 into the person from image 2, as one finished ${PHOTO_STYLES.has(config.stylePreset) ? 'realistic photo' : 'picture'}.`,
    'Keep the exact pose of image 1: body position, every limb, crossed or bent legs, head tilt, camera angle and framing.',
    `The pose: ${POSE_SLOT}.`,
    active.character
      ? 'Image 2 is a character sheet that shows the same person several times. Keep the face, hairstyle, hair color and body proportions. Do not copy its layout, labels or panels.'
      : `The person has the face, hairstyle${hair} and hair color of image 2.`,
    outfit
      ? `The person wears the complete outfit of image 3${outfitName}: every garment, the shoes, the bag and all accessories exactly as shown, same colors, sleeve lengths and fabrics. Image 3 shows only what to wear, not how to stand; the clothes follow the pose of image 1.`
      : 'The person wears the same clothes, shoes and accessories as in image 2.',
    'Exactly two arms and two legs. No mannequin, line art or joints in the result.',
    style ? `Style: ${style}` : '',
    'This is one picture of a series: the person, hair, makeup and outfit stay the same, only the pose and the camera angle change.',
    `Scene: ${SCENE_SLOT}. The whole series has the same place, light and colors.`,
    'No text, logo or watermark.',
  ].filter(Boolean).join('\n')
}

export function shotPromptTemplate(recipe: RecipeState, config: ApiConfig): string {
  if (promptFamily(config) === 'flux') return fluxTemplate(recipe, config)
  const workflowImages = config.activeProvider === 'comfyui' && recipe.workflowImagesIdentity === workflowIdentity(config.comfyuiParams.workflowJson)
    ? Object.values(recipe.workflowImages || {}) : []
  const pose: PoseItem = { id: 'template', 体系: '', 姿势编号: '', 分类: '', 姿势名称: POSE_SLOT, 角度: '', 缩略图: '', 原图: '', 检索: '' }
  return [
    buildRecipePrompt({ ...recipe, pose }, config.stylePreset, workflowImages),
    '同组写真：本图是同一组写真中的一张。整组的人物身份、发型、妆容、服装与配饰必须完全一致，只改变姿势与镜头角度。',
    `拍摄场景：${SCENE_SLOT}。整组使用同一场景、光线与色调。`,
  ].join('\n')
}

export const poseText = (pose: PoseItem) =>
  pose.source === 'custom' ? pose.姿势说明?.trim() ?? '' : [pose.姿势名称, pose.角度].filter(Boolean).join('，')

/** A line whose slot stays empty is left out, so nothing in the prompt points at missing information. */
export function fillShotPrompt(template: string, pose: PoseItem, scene: string, family: PromptFamily): string {
  const place = scene.trim() || (family === 'flux' ? 'plain light gray studio background' : '')
  return ([[POSE_SLOT, poseText(pose)], [SCENE_SLOT, place]] as const).reduce(
    (text, [slot, value]) => value
      ? text.replaceAll(slot, () => value)
      : text.replaceAll(`（${slot}）`, '').split('\n').filter((line) => !line.includes(slot)).join('\n'),
    template,
  )
}

/**
 * FLUX.2 keeps the first image and changes it to match the others. With the outfit or the portrait first, a seated
 * pose often ends up standing like the outfit picture; with the pose first it does not.
 */
export function poseFirstConfig(config: ApiConfig): ApiConfig {
  if (promptFamily(config) !== 'flux') return config
  const params = config.comfyuiParams
  const workflow = JSON.parse(params.workflowJson)
  let conditioning = [params.promptNodeId, 0]
  for (const id of [params.poseNodeId, params.portraitNodeId, params.costumeNodeId]) {
    const reference = workflow[`${id}3`]
    if (reference?.class_type !== 'ReferenceLatent') continue
    reference.inputs.conditioning = conditioning
    conditioning = [`${id}3`, 0]
  }
  for (const node of Object.values<any>(workflow)) {
    if (node.class_type === 'CFGGuider') node.inputs.positive = conditioning
    if (node.class_type === 'ConditioningZeroOut') node.inputs.conditioning = conditioning
  }
  const workflowJson = JSON.stringify(workflow)
  // The nodes keep their ids, so changed parameters still apply to the reordered workflow.
  const parameterOverrides = params.parameterOverrides && params.parameterOverrides.workflowId === workflowIdentity(params.workflowJson)
    ? { ...params.parameterOverrides, workflowId: workflowIdentity(workflowJson) } : undefined
  return { ...config, comfyuiParams: { ...params, workflowJson, parameterOverrides } }
}
