import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GenerationBatch, type BatchProgress, type GenerationOutcome } from '../src/lib/generationBatch'
import {
  activeSet, addPoses, burstBlockers, burstJobs, createSet, customPose, depthJob, EMPTY_PHOTOSHOOT, movePose, photoAspect,
  type PosePhoto, PROPOSAL_FOCUS, patchSet, proposalConfig, proposalJobs, removeSet, removeShots, setAllDepth, setAllViews, type Shot, shotJob, markSeen, canRepair, earlierShot, repairedShot, shotFileNames, toggleFavorite, promptStillFits, groupLight, groupShotPrompt, ownPrompt,
} from '../src/lib/photoshoot'
import { poseHasDepth, poseImagePath, poseThumbPath, recipeBackup } from '../src/lib/recipeImages'
import { workflowIdentity } from '../src/lib/comfyWorkflowParameters'
import en from '../src/i18n/locales/en'
import th from '../src/i18n/locales/th'
import { ARM_POSES, BODY_POSES, photoName, poseTitle, setBodyPose, toggleArmPose } from '../src/lib/poseDescription'
import { customOutfit, outfitJobs, type OutfitPhoto } from '../src/lib/outfitExtract'
import { cleanDescription, DESCRIBE_LOADER, describeLanguage, describeWorkflow, lookWorkflow, posePhotoWorkflow, withDescription } from '../src/lib/describe'
import { newScene, sceneJobs, type ScenePhoto } from '../src/lib/sceneExtract'
import { addAngleOption, angleJobs, anglePoses, canBend, chosenImage, missingAngles, newMyPose, replacePoseImage } from '../src/lib/poseAngles'
import { orbit, angleCamera, bodyWorkflow, facing, leanOnFloor, PROBE, quaternion, readBody } from '../src/lib/bodyCamera'
import { bestSpot, floorAt, measureRoom, placeBody, project, roomAxes, seenFrom } from '../src/lib/room'
import { blendPrompt, pastePlace, personCut, withRoomShot } from '../src/lib/roomShot'
import { bodyView, endWords, isTurned, turnedWords } from '../src/lib/poseView'
import { feetWords, headHidden, leanOf, restOf, tipped } from '../src/lib/bodyLevel'
import { fillGaps, findRepeat, knownPixels, redrawRoom, steepCamera } from '../src/lib/roomCamera'
import { IMPROVEMENTS } from '../src/lib/promptImprovements'
import { changedLine, HISTORY_LIMIT, type PromptVersion, recordVersion, saveVersion, toggleLine, versionsOf } from '../src/lib/promptVersions'
import { figureBox, findHead, headScale, neckPoint, shrinkHead } from '../src/lib/poseProportions'
import { DEFAULT_LIGHT } from '../src/lib/lightSetup'
import { zipFiles } from '../src/lib/zip'
import { longHems, setKnownOutfits } from '../src/lib/outfitWords'
import { bodyPicture, bodyWords, headSide, sitsAtTable } from '../src/lib/poseWords'
import { poseText, shotPromptTemplate } from '../src/lib/shotPrompt'
import { candidatePresets, posePresets } from '../src/lib/comfyPresets'
import { installedComfyPreset } from '../src/services/aiGenerator'
import { COMFYUI_WORKFLOW_TEMPLATES, comfyPresetParams, FLUX2_KLEIN_SINGLE_IMAGE, parseComfyWorkflowNodes } from '../src/services/aiShared'
import { DEFAULT_API_CONFIG } from '../src/store/studioConfig'
import type { ApiConfig, CostumeItem, PortraitItem, PoseItem, RecipeState } from '../src/types/gallery'

const pose = (id: string): PoseItem => ({ id, 体系: '全身单人・标准系', 姿势编号: 'P1', 分类: '站姿', 姿势名称: `姿势${id}`, 角度: '正面', 缩略图: `thumbs/${id}.jpg`, 原图: `img/${id}.png`, 检索: '' })
const portrait = { id: 'm', 发型名称: '短发', 标题: '短发', 发长: '短发', 原图: 'img/portrait/m.webp', 缩略图: 'thumbs/portrait/m.webp' } as PortraitItem
const recipe: RecipeState = { mode: 'mix', portrait, costume: null, pose: pose('studio') }
const withKey = (provider: ApiConfig['activeProvider']): ApiConfig => ({
  ...DEFAULT_API_CONFIG, activeProvider: provider,
  providers: { ...DEFAULT_API_CONFIG.providers, [provider]: { ...DEFAULT_API_CONFIG.providers[provider], apiKey: 'test' } },
})
const group = () => addPoses(createSet(EMPTY_PHOTOSHOOT, 's', 'Set'), 's', [pose('a'), pose('b'), pose('c')])
const shot = (poseId: string): Shot => ({ id: `shot-${poseId}`, setId: 's', poseId, poseName: '', createdAt: 0, provider: 'gemini', model: '', prompt: '' })

test('the queue passes each position once and generates images added while it runs', async () => {
  const seen: number[] = []
  const updates: (BatchProgress | null)[] = []
  const batch: GenerationBatch = new GenerationBatch(2, async (index) => {
    seen.push(index)
    if (index === 1) assert.equal(batch.add(2), true)
    return 'saved'
  }, (update) => updates.push(update))
  await batch.run()
  assert.deepEqual(seen, [0, 1, 2, 3])
  assert.equal(updates.at(-1), null)
  assert.equal(batch.add(1), false)
})

test('a failed image can be retried in place or skipped', async () => {
  const seen: number[] = []
  const results: GenerationOutcome[] = ['saved', 'failed', 'failed', 'saved']
  const updates: (BatchProgress | null)[] = []
  const batch = new GenerationBatch(3, async (index) => { seen.push(index); return results.shift()! }, (update) => updates.push(update))
  await batch.run()
  await batch.run()
  assert.deepEqual(updates.at(-1), { status: 'failed', saved: 1, total: 3 })
  await batch.skip()
  assert.deepEqual(seen, [0, 1, 1, 2])
  assert.equal(updates.at(-1), null)
})

test('skipping a failed last image ends the queue', async () => {
  const updates: (BatchProgress | null)[] = []
  const batch = new GenerationBatch(1, async () => 'failed', (update) => updates.push(update))
  await batch.run()
  await batch.skip()
  assert.equal(updates.at(-1), null)
})

test('a burst makes one job per pose, in group order, with only the pose changing', () => {
  const set = { ...activeSet(group())!, scene: '海边日落', shotsPerPose: 2 }
  const jobs = burstJobs({ recipe, config: withKey('gemini'), set })
  assert.deepEqual(jobs.map((job) => job.recipe.pose?.id), ['a', 'a', 'b', 'b', 'c', 'c'])
  for (const job of jobs) {
    assert.equal(job.recipe.portrait, portrait)
    assert.match(job.prompt, /海边日落/)
    assert.ok(job.prompt.includes(job.recipe.pose!.姿势名称))
    assert.deepEqual(job.target, { kind: 'shot', setId: 's', poseId: job.recipe.pose!.id, family: 'default' })
  }
})

test('new shots stay new until they are opened or the next round starts', () => {
  const shot = (id: string, setId: string): Shot => ({ id, setId, poseId: 'a', poseName: '', createdAt: 1, provider: 'gemini', model: '', prompt: '', isNew: true })
  const state = { ...group(), shots: [shot('1', 's'), shot('2', 's'), shot('3', 'other')] }
  const fresh = (value: typeof state) => value.shots.filter((item) => item.isNew).map((item) => item.id)
  const opened = markSeen(state, 's', ['1']) as typeof state
  assert.deepEqual(fresh(opened), ['2', '3'])
  assert.deepEqual(fresh(markSeen(opened, 's') as typeof state), ['3'])
  assert.equal(markSeen(opened, 's', ['1']), opened)
})

test('continuing a stopped burst queues only the missing shots', () => {
  const set = { ...activeSet(group())!, shotsPerPose: 2 }
  const jobs = burstJobs({ recipe, config: withKey('gemini'), set, shots: [shot('a'), { ...shot('a'), id: 'x' }, shot('b')], onlyMissing: true })
  assert.deepEqual(jobs.map((job) => job.recipe.pose?.id), ['b', 'c', 'c'])
})

test('blockers name what every request would fail on', () => {
  const texts = (value: RecipeState, config: ApiConfig) => burstBlockers(value, config).map((item) => item.text)
  assert.deepEqual(texts(recipe, withKey('gemini')), [])
  assert.deepEqual(texts({ ...recipe, portrait: null }, DEFAULT_API_CONFIG), ['API Key', '人像'])
  assert.deepEqual(texts({ ...recipe, mode: 'character' }, withKey('gemini')), ['角色卡'])
  assert.deepEqual(texts(recipe, withKey('pixai')), ['服装'])
  // The default ComfyUI workflow has a bound costume node and needs no key.
  assert.deepEqual(texts(recipe, { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui' }), ['服装'])
})

test('groups keep order, ignore duplicates and take their shots with them', () => {
  let state = addPoses(group(), 's', [pose('a'), pose('d')])
  assert.deepEqual(activeSet(state)!.poses.map((item) => item.id), ['a', 'b', 'c', 'd'])
  state = movePose(movePose(state, 's', 'c', -1), 's', 'a', -1)
  assert.deepEqual(activeSet(state)!.poses.map((item) => item.id), ['a', 'c', 'b', 'd'])
  state = createSet({ ...state, shots: [shot('a')] }, 't', 'Other')
  assert.equal(activeSet(state)!.id, 't')
  state = removeSet(state, 's')
  assert.deepEqual(state.shots, [])
  assert.equal(activeSet(state)!.id, 't')
})

test('a photo pose serves its mannequin until the depth map exists', () => {
  const custom = customPose('p', 'Photo', 'data:image/png;base64,MANNEQUIN')
  assert.equal(poseHasDepth(custom), false)
  assert.equal(poseImagePath({ ...custom, useDepth: true }), custom.原图)
  const ready = { ...custom, 深度图: 'data:image/png;base64,DEPTH', useDepth: true }
  assert.equal(poseImagePath(ready), ready.深度图)
  assert.equal(poseThumbPath(ready), ready.深度图)
  assert.equal(poseThumbPath(ready, false), custom.原图)
  // Library poses still use the depth files.
  assert.equal(poseImagePath({ ...pose('a'), useDepth: true }), 'img/depth/a.webp')
  const state = setAllDepth(addPoses(group(), 's', [custom]), 's', true)
  assert.deepEqual(activeSet(state)!.poses.map((item) => item.useDepth), [true, true, true, false])
  assert.equal(recipeBackup({ ...recipe, pose: custom }).pose, null)
})

test('nine proposals share the photo but check nine different parts', () => {
  const photo: PosePhoto = { id: 'photo', name: 'Photo', url: 'data:image/png;base64,PHOTO', aspect: 'landscape', proposals: [] }
  const config = withKey('gemini')
  const jobs = proposalJobs(photo, 9, config)
  assert.equal(new Set(jobs.map((job) => job.prompt)).size, 9)
  assert.equal(PROPOSAL_FOCUS.length, 9)
  for (const job of jobs) {
    // Order matters: the prompt calls the style image 图1 and the photo 图2.
    assert.equal(job.recipe.character?.原图, 'img/full_single_P018_front.png')
    assert.equal(poseImagePath(job.recipe.pose!), photo.url)
    assert.equal(job.config.geminiParams.aspectRatio, '4:3')
    assert.equal(job.config.providers.gemini.apiKey, 'test')
  }
  const depth = depthJob('s', customPose('p', 'Photo', 'data:image/png;base64,M'), 'portrait', config)
  assert.equal(depth.recipe.pose?.原图, 'data:image/png;base64,M')
  assert.deepEqual(depth.target, { kind: 'depth', setId: 's', poseId: 'p' })
})

test('proposals run on the two-image ComfyUI workflow and never change the saved settings', () => {
  const before = structuredClone(DEFAULT_API_CONFIG)
  const config = proposalConfig(DEFAULT_API_CONFIG, 'square')
  assert.equal(config.comfyuiParams.costumeNodeId, 'none')
  assert.equal(config.gptParams.size, '1024x1024')
  assert.deepEqual(DEFAULT_API_CONFIG, before)
  assert.deepEqual([photoAspect(900, 1200), photoAspect(1600, 900), photoAspect(1000, 1000)], ['portrait', 'landscape', 'square'])
})

const comfyConfig = (preset: 'qwen2509_3img' | 'flux2klein_3img'): ApiConfig => ({
  ...DEFAULT_API_CONFIG, activeProvider: 'comfyui', comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams(preset) },
})

test('every FLUX.2 workflow is fully linked, and the pose image sets the output size', () => {
  const { flux2klein_3img: three, flux2klein_2img: two } = COMFYUI_WORKFLOW_TEMPLATES
  for (const [{ workflow, defaults }, references] of [[three, 3], [two, 2], [FLUX2_KLEIN_SINGLE_IMAGE, 1]] as const) {
    for (const node of Object.values(workflow)) {
      for (const value of Object.values(node.inputs)) if (Array.isArray(value)) assert.ok(workflow[value[0]], `missing node ${value[0]}`)
    }
    const nodes = parseComfyWorkflowNodes(JSON.stringify(workflow))
    assert.equal(nodes.imageNodes.length, references)
    assert.deepEqual(nodes.promptNodes.map((node) => node.id), [defaults.promptNodeId])
    const sizeSource = workflow['40'].inputs.image[0]
    assert.deepEqual(workflow[sizeSource].inputs.image, [defaults.poseNodeId, 0])
  }
})

test('FLUX.2 proposals send the photo alone; other services keep the style image', () => {
  const photo: PosePhoto = { id: 'photo', name: 'Photo', url: 'data:image/png;base64,PHOTO', aspect: 'portrait', hint: 'hands behind the back', proposals: [] }
  const [job, ...rest] = proposalJobs(photo, 9, comfyConfig('flux2klein_3img'))
  assert.equal(job.recipe.character, null)
  assert.equal(job.config.comfyuiParams.portraitNodeId, 'none')
  assert.equal(job.config.comfyuiParams.workflowJson, JSON.stringify(FLUX2_KLEIN_SINGLE_IMAGE.workflow))
  for (const item of [job, ...rest]) assert.match(item.prompt, /hands behind the back/)
  // Without a hint one proposal guesses at hidden hands, so the nine still differ.
  assert.equal(new Set(proposalJobs({ ...photo, hint: '' }, 9, comfyConfig('flux2klein_3img')).map((item) => item.prompt)).size, 9)
  const qwen = proposalJobs(photo, 1, comfyConfig('qwen2509_3img'))[0]
  assert.ok(qwen.recipe.character)
  assert.match(qwen.prompt, /hands behind the back/)
  assert.equal(depthJob('s', customPose('p', 'Photo', 'data:,M'), 'portrait', comfyConfig('flux2klein_3img')).recipe.character, null)
})

test('a missing model set switches to an installed workflow with the same references', async () => {
  assert.deepEqual(candidatePresets('qwen2509_3img'), ['qwen2509_3img', 'flux2klein_3img', 'qwen21_3img'])
  assert.deepEqual(posePresets('flux2klein_3img'), ['flux2klein_2img', 'qwen2509_2img'])
  const realFetch = globalThis.fetch
  // Answers like a ComfyUI that knows every node, but only has the files in `installed`.
  const serve = (installed: string[]) => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const path = decodeURIComponent(String(input))
      if (path.endsWith('/system_stats')) return Response.json({ system: {} })
      const cls = path.split('/').pop()!
      const inputs = Object.values(COMFYUI_WORKFLOW_TEMPLATES).flatMap(({ workflow }) => Object.values(workflow)).filter((node) => node.class_type === cls).flatMap((node) => Object.entries(node.inputs))
      const files = Object.fromEntries(inputs.filter(([, value]) => typeof value === 'string' && value.endsWith('.safetensors')).map(([name]) => [name, [installed]]))
      return Response.json({ [cls]: { input: { required: files } } })
    }) as typeof fetch
  }
  try {
    serve(['flux-2-klein-4b-fp8.safetensors', 'qwen_3_4b_fp4_flux2.safetensors', 'flux2-vae.safetensors'])
    assert.equal(await installedComfyPreset(comfyConfig('qwen2509_3img')), 'flux2klein_3img')
    serve([])
    await assert.rejects(installedComfyPreset(comfyConfig('qwen2509_3img')), { kind: 'models', message: /qwen_image_edit_2509/ })
    globalThis.fetch = async () => { throw new TypeError('fetch failed') }
    await assert.rejects(installedComfyPreset(comfyConfig('qwen2509_3img')), { kind: 'offline' })
  } finally {
    globalThis.fetch = realFetch
  }
})

/** Images a sampler sees, first one first: follow the chain back from its guider. */
const referenceOrder = (workflow: any, guider: string) => {
  const order: string[] = []
  for (let id = workflow[guider].inputs.positive[0]; workflow[id].class_type === 'ReferenceLatent'; id = workflow[id].inputs.conditioning[0]) order.unshift(workflow[id].inputs.latent[0])
  return order
}

test('a FLUX.2 shot makes pose, person and outfit at once, pose first, and keeps changed parameters', () => {
  const costume = { id: 'c', 服装名称: '酒红色女衫', 预览图: 'img/c.webp', 缩略图: '', 标签: [] } as unknown as RecipeState['costume']
  const base = comfyConfig('flux2klein_3img')
  const config = { ...base, comfyuiParams: { ...base.comfyuiParams, parameterOverrides: { workflowId: workflowIdentity(base.comfyuiParams.workflowJson), values: { '44': { steps: 6 } } } } }
  const seated = customPose('p', 'Seated', 'data:,M', 'sitting cross-legged')
  const set = activeSet(group())!
  const job = shotJob({ ...recipe, costume }, config, set, seated)
  const params = job.config.comfyuiParams
  const workflow = JSON.parse(params.workflowJson)
  assert.deepEqual(referenceOrder(workflow, '42'), ['32', '12', '22'])
  // The first of the steps does not see the upright clothes, the others carry on from it without new noise.
  assert.deepEqual(referenceOrder(workflow, '96'), ['32', '12'])
  assert.deepEqual([workflow['98'].inputs.sigmas, workflow['98'].inputs.guider], [['97', 0], ['96', 0]])
  assert.deepEqual([workflow['47'].inputs.sigmas, workflow['47'].inputs.guider, workflow['47'].inputs.latent_image], [['97', 1], ['42', 0], ['98', 0]])
  assert.equal(workflow[workflow['47'].inputs.noise[0]].class_type, 'DisableNoise')
  assert.equal(workflow[workflow['98'].inputs.noise[0]].class_type, 'RandomNoise')
  for (const node of Object.values<any>(workflow)) for (const value of Object.values(node.inputs)) if (Array.isArray(value)) assert.ok(workflow[value[0]], `missing node ${value[0]}`)
  assert.equal(params.parameterOverrides?.workflowId, workflowIdentity(params.workflowJson))
  assert.match(job.prompt, /Pose: sitting cross-legged\./)
  assert.match(job.prompt, /outfit of image 3: every garment and the shoes/)
  // What a prompt names appears in the picture: clothes that are not in the outfit must not be in it.
  assert.match(job.prompt, /Skin has the same natural tone as the face, wherever the outfit leaves it bare in image 3\./)
  assert.doesNotMatch(job.prompt, /\b(coats?|skirts?|socks?|leggings|sleeves?|chair|box)\b|gray (top|clothes|sleeveless)|---/i)
  // Only the face comes from the portrait, unless it also shows the clothes.
  const portraitSize = (item: typeof job) => JSON.parse(item.config.comfyuiParams.workflowJson)['11'].inputs.megapixels
  assert.deepEqual([portraitSize(job), portraitSize(shotJob(recipe, config, set, seated)) > 0.25], [0.25, true])
  // Without an outfit picture there is nothing to hold back.
  assert.equal(JSON.parse(shotJob(recipe, config, set, seated).config.comfyuiParams.workflowJson)['98'], undefined)
  // The saved settings and the other services keep their order.
  assert.equal(config.comfyuiParams.workflowJson, base.comfyuiParams.workflowJson)
  assert.match(shotJob(recipe, withKey('gemini'), set, seated).prompt, /按照图2中人体模型.*（sitting cross-legged）/)
})

test('library poses say what the body rests on, and own words replace the automatic ones', () => {
  const sitting = { ...pose('a'), 分类: '坐姿' }
  assert.match(poseText(sitting, 'flux'), /^sitting flat on the floor, /)
  assert.equal(poseText({ ...sitting, 姿势说明: ' mine ' }, 'flux'), 'mine')
  assert.equal(poseText(sitting), '姿势a，正面')
})

test('outfits are extracted upright and keep their words in the prompts', () => {
  const photo: OutfitPhoto = { id: 'o', name: 'Knight', url: 'data:,O', aspect: 'landscape', style: 'cosplay', hint: 'silver armor', proposals: [] }
  const [job] = outfitJobs(photo, 1, comfyConfig('flux2klein_3img'))
  assert.deepEqual(job.target, { kind: 'outfit', photoId: 'o' })
  assert.match(job.prompt, /silver armor[\s\S]*cosplay/)
  assert.doesNotMatch(job.prompt, /[{}]/)
  assert.match(outfitJobs({ ...photo, hint: '' }, 1, comfyConfig('flux2klein_3img'))[0].prompt, /empty gray background/)
  assert.doesNotMatch(outfitJobs({ ...photo, hint: '' }, 1, comfyConfig('flux2klein_3img'))[0].prompt, /named here/)
  assert.doesNotMatch(outfitJobs({ ...photo, hint: '' }, 1, withKey('gemini'))[0].prompt, /[{}]|服装说明/)
  const worn = { ...recipe, costume: customOutfit('o', 'Knight', 'data:,O', 'silver armor') }
  const target = shotJob(worn, withKey('gemini'), activeSet(group())!, pose('a')).target
  assert.deepEqual(target.kind === 'shot' && target.look, { kind: 'costume', id: 'o', name: 'Knight' })
  for (const config of [comfyConfig('flux2klein_3img'), withKey('gemini')]) assert.match(shotPromptTemplate(worn, config), /silver armor/)
  assert.equal(recipeBackup(worn).costume, null)
})

test('prompt versions: names stay, history is limited, one click adds and removes a line', () => {
  let list: PromptVersion[] = []
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) list = recordVersion(list, { id: `h${i}`, scope: 'a', text: `text ${i}`, createdAt: i })
  list = saveVersion(list, { id: 's', scope: 'a', text: 'text 20', name: 'Best', createdAt: 100 })
  list = recordVersion(recordVersion(list, { id: 'x', scope: 'a', text: 'text 20', createdAt: 101 }), { id: 'b', scope: 'b', text: 'other', createdAt: 102 })
  const { saved, history } = versionsOf(list, 'a')
  assert.deepEqual(saved.map((item) => item.name), ['Best'])
  assert.equal(history.length, HISTORY_LIMIT - 1)
  assert.equal(history[0].text, `text ${HISTORY_LIMIT + 4}`)
  assert.equal(changedLine('same\nnew', 'same\nold'), 'new')
  assert.equal(toggleLine(toggleLine('a\nb', 'c'), 'c'), 'a\nb')
  for (const { label } of Object.values(IMPROVEMENTS).flat()) assert.ok(en[label] && th[label], label)
})

test('an edited group prompt fills its slots per pose, and empty slots leave no trace', () => {
  const state = patchSet(group(), 's', { scene: '海边 $& 日落', prompts: { default: 'A {pose}\nB {scene}\nC' } })
  const prompts = burstJobs({ recipe, config: withKey('gemini'), set: activeSet(state)! }).map((job) => job.prompt)
  assert.deepEqual(prompts, ['a', 'b', 'c'].map((id) => `A 姿势${id}，正面\nB 海边 $& 日落\nC`))
  const unnamed = customPose('p', 'Photo', 'data:,M')
  assert.equal(shotJob(recipe, withKey('gemini'), { ...activeSet(state)!, scene: '' }, unnamed).prompt, 'C')
  for (const config of [withKey('gemini'), comfyConfig('flux2klein_3img')]) assert.doesNotMatch(shotJob(recipe, config, activeSet(group())!, unnamed).prompt, /[{}]|（）/)
  // The prompt for one image order is not used for the other.
  assert.doesNotMatch(shotJob(recipe, comfyConfig('flux2klein_3img'), activeSet(state)!, unnamed).prompt, /^A /)
  assert.equal(shotJob(recipe, withKey('gemini'), activeSet(state)!, unnamed, 'mine').prompt, 'mine')
  // Slots copied into the prompt of one shot are filled in as well.
  assert.equal(shotJob(recipe, withKey('gemini'), activeSet(state)!, pose('a'), 'own {pose}').prompt, 'own 姿势a，正面')
})

test('pose words name the pose and file names without meaning are dropped', () => {
  const bodies = ['Standing', 'Kneeling']
  let text = setBodyPose('arms free', 'Standing', bodies, ', ')
  text = setBodyPose(text, 'Kneeling', bodies, ', ')
  assert.equal(text, 'Kneeling, arms free')
  text = toggleArmPose(text, 'One hand up', ', ')
  assert.equal(poseTitle(text, 'x'), 'Kneeling · arms free')
  assert.equal(toggleArmPose(text, 'One hand up', ', '), 'Kneeling, arms free')
  assert.equal(poseTitle('', 'Photo pose'), 'Photo pose')
  assert.equal(poseTitle('Sitting on the floor with one leg bent, one hand grasping the foot of the extended leg', 'x'), 'Sitting on the floor with one leg bent')
  assert.deepEqual(['8a4cf015-image.png', 'IMG_2041.jpg', 'Screenshot 2026-12-25 at 10.22.33.png', 'seated-window.jpg'].map(photoName), ['', '', '', 'seated window'])
  for (const pose of [...BODY_POSES, ...ARM_POSES]) assert.ok(en[pose] && th[pose], pose)
})

/** A standing figure in outlines: an oval head on a neck and a body. */
function figure(withHead = true) {
  const width = 300, height = 400
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const ink = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) data.fill(0, ((Math.round(y) + dy) * width + Math.round(x) + dx) * 4, ((Math.round(y) + dy) * width + Math.round(x) + dx) * 4 + 3)
  }
  for (let a = 0; withHead && a < 720; a++) ink(150 + Math.cos((a * Math.PI) / 360) * 26, 70 + Math.sin((a * Math.PI) / 360) * 34)
  for (let y = 103; y < 120; y++) { ink(142, y); ink(158, y) }
  for (let x = 110; x <= 190; x++) { if (x < 142 || x > 158) ink(x, 120); ink(x, 370) }
  for (let y = 120; y <= 370; y++) { ink(110, y); ink(190, y) }
  return { data, width, height }
}

test('the head of a drawing is found and shrinks towards the neck, the body stays', () => {
  const pixels = figure()
  const head = findHead(pixels)
  assert.ok(head)
  assert.ok(Math.hypot(head.x - 150, head.y - 70) < 4, `centre ${head.x}, ${head.y}`)
  assert.ok(Math.abs(head.long - 34) < 4 && Math.abs(head.short - 26) < 4)
  const result = shrinkHead(pixels, head, neckPoint(pixels, head), 0.8)
  const top = ({ data }: typeof pixels) => { for (let y = 0; y < 400; y++) if (data[(y * 300 + 150) * 4] < 120) return y; return -1 }
  assert.ok(Math.abs(top(result) - top(pixels) - 68 * 0.2) < 3, `head top moved from ${top(pixels)} to ${top(result)}`)
  assert.deepEqual(result.data.slice(130 * 300 * 4), pixels.data.slice(130 * 300 * 4))
})

test('a drawing without a head and a flat picture stay as they are', () => {
  assert.equal(findHead(figure(false)), null)
  assert.equal(findHead({ data: new Uint8ClampedArray(300 * 400 * 4).fill(30), width: 300, height: 400 }), null)
})

test('sitting poses get the smallest heads, poses seen from below keep most of it', () => {
  const scale = (分类: string, 角度: string) => headScale({ 分类, 角度 })
  assert.ok(scale('坐姿', '正面') < scale('站姿', '正面'))
  assert.ok(scale('站姿', '正面') < scale('坐姿', '仰视'))
})

test('shots ask for adult proportions unless the group follows the drawing', () => {
  const flux: ApiConfig = { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui', comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams('flux2klein_3img') } }
  const set = group().sets[0]
  const adult = shotJob(recipe, flux, set, set.poses[0]), drawn = shotJob(recipe, flux, { ...set, body: 'drawing' }, set.poses[0])
  assert.equal(adult.recipe.pose?.adultBody, true)
  assert.match(adult.prompt, /170 cm tall/)
  assert.equal(drawn.recipe.pose?.adultBody, false)
  assert.doesNotMatch(drawn.prompt, /170 cm tall/)
  assert.equal(shotJob(recipe, { ...flux, stylePreset: 'chibi_box' }, set, set.poses[0]).recipe.pose?.adultBody, false)
  assert.equal(shotJob(recipe, withKey('gemini'), set, set.poses[0]).recipe.pose?.adultBody, false)
})

test('a close-up draws a part of the finished picture again', () => {
  const config = comfyConfig('flux2klein_3img'), set = group().sets[0]
  const nodes = (framing?: PoseItem['framing']) => JSON.parse(shotJob(recipe, config, set, { ...set.poses[0], framing }).config.comfyuiParams.workflowJson)
  const [full, waist, top] = [nodes(), nodes('waist'), nodes('top')]
  assert.equal(full['81'] ?? waist['81'], undefined)
  assert.equal(top['81'].class_type, 'ImageCrop')
  assert.deepEqual(top['80'].inputs.image, full['49'].inputs.images, 'starts from the finished picture')
  assert.deepEqual(top['49'].inputs.images, ['93', 0])
  assert.match(top['84'].inputs.text, /realistic photo.*between shoulders and waist/)
  const { prompt } = shotJob(recipe, config, set, { ...set.poses[0], framing: 'top' })
  assert.match(prompt, /framed from the waist up/)
  assert.doesNotMatch(prompt, /knees and feet stay/)
})

test('a fixed shot is compared with its original, any other one with the shot before it', () => {
  const at = (id: string, createdAt: number, extra: Partial<Shot> = {}): Shot => ({ ...shot('a'), id, createdAt, ...extra })
  const shots = [at('4', 4, { fixOf: '1' }), at('3', 3), at('2', 2), at('1', 1), { ...shot('b'), createdAt: 0 }]
  assert.deepEqual(shots.map((item) => earlierShot(shots, item)?.id), ['1', '2', '1', undefined, undefined])
  assert.equal(earlierShot(shots.filter((item) => item.id !== '1'), shots[0])?.id, '3')
  const starred = toggleFavorite({ ...group(), shots }, '2')
  assert.deepEqual(starred.shots.filter((item) => item.favorite).map((item) => item.id), ['2'])
  assert.equal(toggleFavorite(starred, '2').shots.some((item) => item.favorite), false)
})

test('deleting several shots keeps all the others', () => {
  const shots = ['1', '2', '3'].map((id): Shot => ({ ...shot('a'), id }))
  const state = { ...group(), shots }
  assert.deepEqual(removeShots(state, ['1', '3']).shots.map((item) => item.id), ['2'])
  assert.deepEqual(removeShots(state, []).shots, shots)
  assert.equal(removeShots(state, ['1']).sets, state.sets)
})

test('downloads keep the gallery order in names every system accepts', async () => {
  assert.deepEqual(shotFileNames(['A/B: "c"', ''], ['png', 'jpg']), ['1 A B c.png', '2.jpg'])
  assert.equal(shotFileNames(Array(10).fill('x'), Array(10).fill('png'))[0], '01 x.png')
  const zip = new Uint8Array(await (await zipFiles([{ name: '1 姿势.txt', blob: new Blob(['123456789']), date: new Date(2026, 0, 2, 3, 4, 6) }])).arrayBuffer())
  const view = new DataView(zip.buffer)
  assert.equal(view.getUint32(0, true), 0x04034b50)
  assert.equal(view.getUint32(14, true), 0xcbf43926)
  const end = zip.length - 22
  assert.equal(view.getUint32(end, true), 0x06054b50)
  assert.equal(view.getUint32(view.getUint32(end + 16, true), true), 0x02014b50)
})

const fluxConfig: ApiConfig = { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui', comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams('flux2klein_3img') } }
const loft = newScene('loft', 'Loft', 'data:image/png;base64,AA', ' old brick loft ')
const dressed: RecipeState = { ...recipe, costume: customOutfit('o', 'Blazer', 'data:image/png;base64,BB', 'beige blazer') }

test('without a scene a group keeps the plain studio and the same workflow', () => {
  const set = group().sets[0]
  const job = shotJob(dressed, fluxConfig, set, set.poses[0])
  assert.match(job.prompt, /plain light gray studio background/)
  assert.equal(job.recipe.workflowImages, undefined)
  assert.equal(JSON.parse(job.config.comfyuiParams.workflowJson)['70'], undefined)
  assert.equal(job.target.kind === 'shot' && job.target.place, undefined)
})

test('the prompt describes the outfit by its picture, not by its short library name', () => {
  const flux = comfyConfig('flux2klein_3img')
  const costume = { id: 'c', 服装名称: '蓝色吊带衫・白色运动鞋', 预览图: 'img/c.webp', 缩略图: '', 标签: [], 关键词: '' } as unknown as CostumeItem
  const prompt = (item: CostumeItem) => shotJob({ ...recipe, costume: item }, flux, group().sets[0], pose('a')).prompt
  try {
    assert.match(prompt(costume), /image 3 \(白色运动鞋\)/, 'only the shoes of the name')
    setKnownOutfits({ c: 'white lace camisole, white sneakers', 'c:back': 'plain white back' })
    assert.match(prompt(costume), /image 3 \(white lace camisole, white sneakers\)/)
    assert.match(prompt({ ...costume, selectedView: 'back' }), /\(plain white back\)/)
    assert.match(prompt(customOutfit('o', 'Coat', 'data:,O', 'long red coat')), /\(long red coat\)/)
    setKnownOutfits({ o: 'blue coat' })
    assert.match(prompt(customOutfit('o', 'Coat', 'data:,O', 'long red coat')), /\(blue coat\)/, 'a corrected text wins')
  } finally { setKnownOutfits({}) }
})

test('a long skirt says that it covers the legs of the mannequin', () => {
  const long = 'long dark gray pleated skirt that covers the legs down to the ankles'
  assert.equal(longHems('blue top, dark gray pleated skirt to ankle-length, black sandals'), `blue top, ${long}, black sandals`)
  assert.equal(longHems('ankle-length dark gray pleated skirt'), long)
  assert.equal(longHems(long), long)
  assert.equal(longHems('red pleated hakama skirt'), 'long red pleated hakama skirt that covers the legs down to the ankles')
  for (const same of ['navy pleated mini skirt', 'red ankle-length dress, high slit', 'full-length trousers', 'short black hakama', '']) assert.equal(longHems(same), same)
})

test('library poses say what the body does and on which side the head is', () => {
  const library = JSON.parse(readFileSync(new URL('../data/pose-zh.json', import.meta.url), 'utf8')) as PoseItem[]
  const flux = comfyConfig('flux2klein_3img')
  const words = (id: string, framing?: PoseItem['framing']) => groupShotPrompt(recipe, flux, group().sets[0], { ...library.find((item) => item.id === id)!, framing }).split('\n')[1]
  assert.match(words('full_single_P050_front'), /lying on one side on the floor.* view\. The head is on the right side of the picture, the feet are on the left side\. Same pose/)
  assert.match(words('full_single_P050_side'), /The head is on the left side/)
  assert.match(words('full_sexy_P074_front'), /, side view\. Same pose/, 'the drawing shows the side')
  assert.match(words('full_sexy_P072_low'), /belly faces up, both hands and both feet stand on the floor/)
  assert.doesNotMatch(words('full_single_P001_front'), /The head is on/)
  assert.doesNotMatch(words('full_single_P050_front', 'waist'), /The head is on/, 'a closer shot shows no feet')
  // Every single pose that is not a plain standing one of the standard group has words of its own.
  for (const item of library) if (item.id.startsWith('full_single_') && item.分类 !== '站姿') assert.ok(bodyWords(item.id), item.id)
  assert.equal(headSide('my-own-photo') + (bodyWords('my-own-photo') ?? ''), '')
})

test('a prompt with the removed step that put gray clothes on first is not used any more', () => {
  const flux = comfyConfig('flux2klein_3img')
  const old = 'One photo of {pose}.\nplain gray sports top\n---\nChange only the clothes.'
  const plain = group().sets[0], set = { ...plain, prompts: { flux: old } }
  const automatic = groupShotPrompt(recipe, flux, plain, plain.poses[0])
  assert.equal(ownPrompt(set, 'flux'), undefined)
  assert.equal(ownPrompt({ ...plain, prompts: { flux: 'Mine {pose}' } }, 'flux'), 'Mine {pose}')
  assert.equal(shotJob(recipe, flux, set, plain.poses[0]).prompt, automatic)
  assert.equal(shotJob(recipe, flux, plain, plain.poses[0], old).prompt, automatic, 'a prompt from an old shot')
  const shot = { id: 's', setId: set.id, poseId: 'a', poseName: '', createdAt: 1, provider: 'comfyui' as const, model: '', prompt: old, family: 'flux' as const }
  assert.deepEqual([promptStillFits(shot, flux, set), promptStillFits({ ...shot, prompt: automatic }, flux, set)], [false, true])
})

test('the scene picture is the last image', () => {
  const set = { ...group().sets[0], sceneImage: loft, scene: 'evening' }
  const job = shotJob(dressed, fluxConfig, set, set.poses[0])
  const workflow = JSON.parse(job.config.comfyuiParams.workflowJson)
  assert.equal(workflow['70'].class_type, 'LoadImage')
  assert.equal(job.recipe.workflowImages?.['70']?.url, loft.url)
  assert.equal(job.recipe.workflowImagesIdentity, workflowIdentity(job.config.comfyuiParams.workflowJson))
  assert.deepEqual([referenceOrder(workflow, '42').at(-1), referenceOrder(workflow, '96')], ['702', ['32', '12', '702']])
  assert.match(job.prompt, /the place of image 4 surrounds the person.*\(old brick loft, evening\)/)
  assert.match(shotJob(recipe, fluxConfig, set, set.poses[0]).prompt, /the place of image 3/)
  assert.doesNotMatch(job.prompt, /flat and empty|plain light gray studio/)
  assert.deepEqual(job.target.kind === 'shot' && job.target.place, { id: 'loft', name: 'Loft' })
})

test('an edited group prompt and a fix prompt use the scene picture too', () => {
  const set = { ...group().sets[0], sceneImage: loft, prompts: { flux: 'Mine. Scene: {scene}.' } }
  assert.match(shotJob(recipe, fluxConfig, set, set.poses[0]).prompt, /^Mine\. Scene: the place of image 3/)
  assert.match(shotJob(recipe, fluxConfig, set, set.poses[0], 'Fix {scene}').prompt, /^Fix the place of image 3/)
})

test('other services get the scene as the last reference, or only its description', () => {
  const set = { ...group().sets[0], sceneImage: loft }
  const gemini = shotJob(recipe, withKey('gemini'), set, set.poses[0])
  assert.deepEqual(gemini.recipe.extraImages?.map((image) => image.url), [loft.url])
  assert.match(gemini.prompt, /最后一张参考图所示的地点/)
  const pixai = shotJob(recipe, withKey('pixai'), set, set.poses[0])
  assert.equal(pixai.recipe.extraImages?.length ?? 0, 0)
  assert.match(pixai.prompt, /old brick loft/)
  assert.doesNotMatch(pixai.prompt, /最后一张参考图/)
  assert.equal(pixai.target.kind === 'shot' && pixai.target.place, undefined)
})

test('the prompt of a shot is reused only in the same scene', () => {
  const set = group().sets[0]
  const made: Shot = { ...shot('a'), family: 'flux' }
  assert.equal(promptStillFits(made, fluxConfig, set), true)
  assert.equal(promptStillFits(made, fluxConfig, { ...set, sceneImage: loft }), false)
  assert.equal(promptStillFits({ ...made, place: { id: 'loft', name: 'Loft' } }, fluxConfig, { ...set, sceneImage: loft }), true)
})

test('scenes are extracted without people, in the shape of the photo, with or without the lights', () => {
  const photo: ScenePhoto = { id: 'p', name: 'Studio', url: 'data:image/png;base64,CC', aspect: 'landscape', proposals: [] }
  const jobs = sceneJobs(photo, 3, fluxConfig)
  assert.equal(jobs.length, 3)
  assert.deepEqual(jobs[0].target, { kind: 'scene', photoId: 'p' })
  assert.match(jobs[0].prompt, /Remove every person/)
  assert.match(jobs[0].prompt, /Also remove all lamps/)
  assert.doesNotMatch(jobs[0].prompt, /\{scene\}|\{lights\}|About the place/)
  assert.match(sceneJobs({ ...photo, keepLights: true, hint: 'brick loft' }, 1, fluxConfig)[0].prompt, /tripods and backdrops stay[^]*About the place: brick loft\./)
  const gemini = sceneJobs(photo, 1, withKey('gemini'))[0]
  assert.equal(gemini.config.geminiParams.aspectRatio, '4:3')
  assert.equal(gemini.recipe.pose?.原图, photo.url)
})

const seated = () => newMyPose({ id: 'p1', url: 'data:mannequin' }, 'Knee up', 'sitting on the floor', { url: 'data:photo', aspect: 'portrait' })

test('a new pose has the angle of its photo and misses the other four', () => {
  const pose = seated()
  assert.deepEqual(missingAngles(pose), ['俯视', '仰视', '侧面', '斜侧'])
  assert.equal(chosenImage(pose, '正面')?.url, 'data:mannequin')
  const high = newMyPose({ id: 'p2', url: 'u' }, '', '', { url: 'p', aspect: 'square', angle: '俯视' })
  assert.deepEqual(missingAngles(high), ['正面', '仰视', '侧面', '斜侧'])
  assert.equal(canBend(high), false)
  assert.equal(canBend(pose), true)
})

test('turned views come from the photo, low views and every other high view from the bent mannequin', () => {
  const bent = { 俯视: ['high1', 'high2', 'high3'], 仰视: ['low1', 'low2', 'low3'] }
  const jobsOf = (angle: '侧面' | '俯视' | '仰视', count = 1, pose = seated()) => angleJobs(pose, angle, count, fluxConfig, bent)
  const [side] = jobsOf('侧面')
  assert.equal(side.recipe.pose?.原图, 'data:photo')
  assert.match(side.prompt, /Side view/)
  assert.match(side.prompt, /About the pose: sitting on the floor\./)
  assert.deepEqual(side.target, { kind: 'angle', poseId: 'p1', angle: '侧面' })
  const [high] = jobsOf('俯视')
  assert.equal(high.recipe.pose?.原图, 'high1')
  assert.match(high.prompt, /Trace image 1[^]*big head and the small feet are right/)
  const more = jobsOf('俯视', 2, addAngleOption(seated(), '俯视', { id: 'h1', url: 'h1' }))
  assert.deepEqual(more.map((job) => job.recipe.pose?.原图), ['data:photo', 'high2'])
  assert.deepEqual(jobsOf('仰视', 4).map((job) => job.recipe.pose?.原图), ['low1', 'low2', 'low3', 'low1'])
  const gemini = angleJobs(seated(), '俯视', 1, withKey('gemini'), bent)[0]
  assert.equal(gemini.recipe.pose?.原图, 'data:photo')
  assert.match(gemini.prompt, /高角度俯视/)
  for (const job of [side, high, gemini]) assert.doesNotMatch(job.prompt, /\{(view|pose)\}/)
})

test('the first image of an angle is used until another option is chosen', () => {
  let pose = addAngleOption(addAngleOption(seated(), '侧面', { id: 's1', url: 'one' }), '侧面', { id: 's2', url: 'two' })
  assert.equal(chosenImage(pose, '侧面')?.url, 'one')
  pose = { ...pose, angles: { ...pose.angles, 侧面: { ...pose.angles.侧面!, chosen: 's2' } } }
  assert.equal(chosenImage(pose, '侧面')?.url, 'two')
  const items = anglePoses(pose)
  assert.deepEqual(items.map((item) => [item.id, item.角度]), [['p1', '正面'], ['p1:侧面', '侧面']])
  assert.match(poseText(items[1], 'flux'), /^sitting on the floor, .*view$/)
})

test('a replaced angle also changes in the groups and loses its old depth map', () => {
  const [, side] = anglePoses(addAngleOption(seated(), '侧面', { id: 's1', url: 'one' }))
  const state = addPoses(group(), 's', [{ ...side, 深度图: 'depth', useDepth: true }])
  const replaced = replacePoseImage(state, side.id, 'two').sets[0].poses.at(-1)!
  assert.deepEqual([replaced.原图, replaced.缩略图, replaced.深度图, replaced.useDepth], ['two', 'two', undefined, false])
  assert.equal(replacePoseImage(state, 'unknown', 'x'), state)
})

test('the box around a drawing', () => {
  const pixels = figure()
  const box = figureBox(pixels)!
  assert.ok(box.x <= 110 && box.x + box.width >= 190 && box.y + box.height >= 370)
  assert.equal(figureBox({ data: new Uint8ClampedArray(40 * 40 * 4).fill(255), width: 40, height: 40 }), null)
})

test('library portraits are young unless the group asks for an old model; other pictures keep their age', () => {
  const flux = comfyConfig('flux2klein_3img')
  const set = group().sets[0]
  const face = (source?: 'upload') => ({ ...recipe, portrait: { ...recipe.portrait!, source } })
  const worn = { ...face(), costume: customOutfit('o', 'Coat', 'data:,O', 'coat') }
  assert.match(groupShotPrompt(worn, flux, set, set.poses[0]), /early twenties/)
  const old = groupShotPrompt(worn, flux, { ...set, age: 'old' }, set.poses[0])
  assert.match(old, /50 years old/)
  assert.doesNotMatch(old, /early twenties/)
  assert.match(groupShotPrompt(face(), withKey('gemini'), set, set.poses[0]), /20 岁出头的成年人/)
  assert.match(groupShotPrompt(face(), withKey('gemini'), { ...set, age: 'old' }, set.poses[0]), /50 岁左右/)
  for (const config of [flux, withKey('gemini')]) assert.doesNotMatch(groupShotPrompt(face('upload'), config, { ...set, age: 'old' }, set.poses[0]), /years old|twenties|人物年龄/)
})

test('an angle that is called a view is not named twice', () => {
  for (const angle of ['正面', '斜侧', '侧面', '俯视', '仰视']) assert.doesNotMatch(poseText({ ...customPose('p', 'P', 'data:,M', 'sitting'), 角度: angle }, 'flux'), /view view/)
  assert.match(poseText({ ...customPose('p', 'P', 'data:,M', 'sitting'), 角度: '斜侧' }, 'flux'), /view$/)
})

test('a 3D body: the direction of the chest, the floor and the cameras around it', () => {
  const { width, height } = PROBE
  const scale = height / (2 * PROBE.distance * Math.tan((PROBE.fov / 2) * Math.PI / 180))
  // A body that is turned by 30 degrees, drawn as the two probe cameras see it.
  const yaw = Math.PI / 6
  const joint = (side: number, y: number) => {
    const [x, z] = [side * Math.cos(yaw), -side * Math.sin(yaw)]
    return { front: [width / 2 + x * scale, height / 2 - y * scale] as [number, number], side: [width / 2 - z * scale, height / 2 - y * scale] as [number, number] }
  }
  const [shoulderR, shoulderL] = [joint(-0.2, 1.4), joint(0.2, 1.4)]
  const dots = { front: { shoulderR: shoulderR.front, shoulderL: shoulderL.front }, side: { shoulderR: shoulderR.side, shoulderL: shoulderL.side } }
  assert.ok(Math.abs(facing(dots.front, dots.side) - 30) < 0.01)
  const box = { left: width / 2 - 0.3 * scale, right: width / 2 + 0.3 * scale, top: height / 2 - 1.7 * scale, bottom: height / 2 }
  const body = readBody(0, dots, { front: box, side: box })
  assert.ok(Math.abs(body.max[1] - 1.7) < 0.01 && Math.abs(body.min[1]) < 0.01)

  const front = angleCamera(body, '正面', 0), side = angleCamera(body, '侧面', 0), other = angleCamera(body, '侧面', 1)
  assert.ok(Math.abs(Math.atan2(front.eye[0], front.eye[2]) * 180 / Math.PI - 30) < 0.01)
  // The usual side view has the face on the right; the first option shows the other side.
  assert.ok(Math.abs(side.eye[0] + other.eye[0]) < 0.01 && Math.abs(side.eye[2] + other.eye[2]) < 0.01)
  assert.ok(angleCamera(body, '俯视', 0).eye[1] > 2)
  // A sitting body is so low that the camera would end up under the floor.
  const low = angleCamera({ ...body, max: [0.3, 0.9, 0.3] }, '仰视', 0)
  assert.ok(Math.abs(low.eye[1] - 0.08) < 0.001)
  for (const { axes } of [front, side, low]) {
    const [x, y, z, w] = quaternion(axes)
    assert.ok(Math.abs(Math.hypot(x, y, z, w) - 1) < 1e-6)
    // The quaternion turns the back axis of an unturned camera into the one of this camera.
    const back = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
    back.forEach((value, i) => assert.ok(Math.abs(value - axes[2][i]) < 1e-6))
  }
  const workflow = bodyWorkflow('a.png', 0, { view: { camera: front, width: 96, height: 128 }, map: { camera: front, width: 96, height: 128, style: 'depth' } })
  assert.deepEqual(workflow.view.inputs.images, ['view-render', 0])
  assert.ok(workflow['view-back'] && !workflow['map-back'])
})

test('poses from a 3D body bring their depth map and keep their proportions', () => {
  let my = addAngleOption(seated(), '侧面', { id: 's1', url: 'flat' })
  my = addAngleOption(my, '侧面', { id: 's2', url: 'body', depth: 'map' }, true)
  const side = anglePoses(my, ['侧面'])[0]
  assert.deepEqual([side.原图, side.深度图, side.fromBody], ['body', 'map', true])
  const set = { ...group().sets[0], poses: [side] }
  assert.equal(shotJob(recipe, comfyConfig('flux2klein_3img'), set, side).recipe.pose?.adultBody, false)
  const state = replacePoseImage(addPoses(group(), 's', [{ ...side, useDepth: true }]), side.id, 'two', 'map2').sets[0].poses.at(-1)!
  assert.deepEqual([state.原图, state.深度图, state.useDepth], ['two', 'map2', true])
})

test('the floor under a resting body is the line from seat to heel', () => {
  // Side view: the seat on the right, the heel on the left and lower, the knee in between is higher.
  const outline = Array<number>(960).fill(-1)
  for (let x = 300; x <= 600; x++) outline[x] = Math.round(700 - (x - 300) * 0.2) - (x > 320 && x < 560 ? 40 : 0)
  const lean = leanOnFloor(outline, 520)
  assert.ok(Math.abs(lean - 11.3) < 0.5, String(lean))
  // The feet of a standing person are too short to tell, and so is a body that would fall over.
  assert.equal(leanOnFloor(outline.map((y, x) => (x > 400 && x < 460 ? y : -1)), 430), 0)
  assert.equal(leanOnFloor(outline, 700), 0)
})

test('a body read from a high or low picture stands over its feet, or lies flat', () => {
  type V = [number, number, number]
  const both = (name: string, [x, y, z]: V) => ({ [`${name}R`]: [x - 0.1, y, z], [`${name}L`]: [x + 0.1, y, z] })
  const upright = {
    nose: [0, 1.6, 0.1], neck: [0, 1.45, 0], ...both('eye', [0, 1.62, 0.08]), ...both('ear', [0, 1.6, 0]), ...both('shoulder', [0, 1.4, 0]), ...both('elbow', [0, 1.1, 0]), ...both('wrist', [0, 0.85, 0]),
    ...both('hip', [0, 0.9, 0]), ...both('knee', [0, 0.5, 0]), ...both('ankle', [0, 0.08, 0]),
  } as unknown as Parameters<typeof leanOf>[0]
  assert.ok(Math.abs(leanOf(upright, 'standing')) < 0.5)
  assert.ok(Math.abs(leanOf(tipped(upright, 40), 'standing') + 40) < 1)
  // One foot behind in the air, which was the lower one in the tilted picture.
  const oneLeg = { ...upright, kneeR: [-0.1, 0.5, -0.1], ankleR: [-0.1, 0.45, -0.5] } as typeof upright
  const up = tipped(oneLeg, -50)
  const level = tipped(up, leanOf(up, 'standing'))
  assert.ok(Math.abs(level.ankleL[2] - level.shoulderL[2]) < 0.12, String([level.ankleL, level.shoulderL]))
  // Drawn from above, a lying person stands on the toes.
  const lying = tipped(upright, 70)
  const flat = tipped(tipped(lying, -60), leanOf(tipped(lying, -60), 'lying'))
  assert.ok(Math.abs(flat.earL[1] - flat.ankleL[1]) < 0.1)
  // Legs that are only raised stay where they are.
  const raised = { ...tipped(upright, 90), ...both('knee', [0, 0.45, -0.9]), ...both('ankle', [0, 0.9, -0.9]) } as typeof upright
  assert.equal(leanOf(raised, 'lying'), 0)

  const named = (id: string, 分类: string, 姿势名称 = '') => restOf({ id, 分类, 姿势名称 })
  assert.deepEqual([named('full_single_P024_low', '站姿'), named('full_sexy_P061_front', '趴卧'), named('full_single_P012_low', '坐姿'), named('upper80v2_P019_high', '可爱系', '将发丝挽至耳后'), named('upper80v2_P044_front', '', '俯卧肘撑'), named('pair_a', '站姿')], ['standing', 'lying', undefined, 'standing', undefined, undefined])
  assert.match(endWords(-1, 0.2), /head is on the left side/)
  assert.match(endWords(0.1, -0.9), /feet are close to the viewer/)
  assert.equal(endWords(0.1, 0.1), '')
  assert.match(feetWords(upright), /Both feet/)
  assert.match(feetWords(oneLeg), /one straight leg/)

  // A bridge hides the head from somebody who stands at the feet, not from the side or behind the head.
  const bridge = { ...upright, ...both('ear', [0, 0.12, -0.75]), ...both('shoulder', [0, 0.15, -0.5]), ...both('hip', [0, 0.5, 0]), ...both('knee', [0, 0.5, 0.4]), ...both('ankle', [0, 0.08, 0.4]) } as typeof upright
  const from = (yaw: number, pitch = 5) => headHidden(bridge, orbit([0, 0.3, 0], yaw, pitch, 4, 40))
  assert.deepEqual([from(0), from(90), from(180)], [true, false, false])
  for (const yaw of [0, 35, 90, 180]) assert.equal(headHidden(upright, orbit([0, 0.9, 0], yaw, 30, 4, 40)), false, 'standing')
})

/** A room of 6 x 5 m with a wall and a box, seen by a camera at 1.4 m that looks down a little. */
function roomPoints() {
  const tilt = (8 * Math.PI) / 180
  const points: number[] = []
  // Room coordinates to camera coordinates, only for what the picture shows.
  const add = (x: number, y: number, z: number) => {
    const h = y - 1.4
    const seen = [x, h * Math.cos(tilt) - z * Math.sin(tilt), h * Math.sin(tilt) + z * Math.cos(tilt)]
    if (seen[2] < -0.5 && Math.abs(seen[0] / seen[2]) <= 0.9 && Math.abs(seen[1] / seen[2]) <= 0.6) points.push(...seen)
  }
  for (let x = -3; x <= 3; x += 0.05) for (let z = -5; z <= -0.5; z += 0.05) add(x, 0, z)
  for (let x = -3; x <= 3; x += 0.05) for (let y = 0; y <= 2.6; y += 0.05) add(x, y, -5)
  for (let x = 0.6; x <= 1.6; x += 0.05) for (let y = 0; y <= 0.8; y += 0.05) add(x, y, -3)
  return new Float32Array(points)
}

test('a measured room: floor, camera height, free floor and a person of the right size', () => {
  const room = measureRoom(roomPoints(), 1200, 800)!
  assert.ok(Math.abs(room.eye - 1.4) < 0.03, String(room.eye))
  assert.ok(Math.abs(room.depth - 5) < 0.1)
  assert.ok(Math.abs(room.focal - 400 / 0.6) < 15, String(room.focal))
  assert.ok(room.free.length > 20)
  // Nobody stands in the box or in the wall.
  assert.ok(room.free.every(([x, z]) => z > -4.7 && !(x > 0.6 && x < 1.6 && Math.abs(z + 3) < 0.3)))

  const [px, py] = project(room, [0.5, 0, -3])
  const spot = floorAt(room, px, py)!
  assert.ok(Math.abs(spot.x - 0.5) < 0.001 && Math.abs(spot.z + 3) < 0.001)
  assert.equal(floorAt(room, 600, 0), null)
  assert.ok(room.free.some(([x, z]) => { const best = bestSpot(room); return best.x === x && best.z === z }))

  // The feet of the placed body are where the spot is, and its size follows from the distance.
  const body = { yaw: 0, min: [-0.25, 0, -0.15], max: [0.25, 1.7, 0.15] } as unknown as Parameters<typeof placeBody>[1]
  const near = placeBody(room, body, { x: 0, z: -2.5 }), far = placeBody(room, body, { x: 0, z: -4 })
  assert.ok(Math.abs(near.camera.eye[1] - room.eye) < 1e-9 && Math.abs(Math.hypot(near.camera.eye[0], near.camera.eye[2]) - 2.5) < 1e-6)
  for (const { crop } of [near, far]) {
    assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.width <= 1.0001 && crop.y + crop.height <= 1.0001)
    assert.ok(Math.abs((crop.width * 1200) / (crop.height * 800) - 0.75) < 0.001)
  }
  assert.ok(far.crop.height < near.crop.height)
  // Only noise: no floor.
  assert.equal(measureRoom(new Float32Array(Array.from({ length: 3000 }, (_, i) => Math.sin(i * 7.3) * 3 - (i % 3 === 2 ? 5 : 0))), 100, 100), null)
})

test('a measured scene puts the pose into the room instead of adding a picture of it', () => {
  const space = measureRoom(roomPoints(), 1200, 800)!
  const config = comfyConfig('flux2klein_3img')
  const scene = { ...newScene('loft', 'Loft', 'data:,L', 'brick loft'), space }
  const set = { ...group().sets[0], sceneImage: scene, spot: { x: 0, z: -3 } }
  const standing = { ...pose('a'), 角度: '正面' }
  const placed = shotJob(recipe, config, set, standing)
  assert.deepEqual([placed.recipe.pose?.room?.id, placed.recipe.pose?.room?.spot, placed.recipe.workflowImages], ['loft', { x: 0, z: -3 }, undefined])
  // The person is shot on white first; the place has a prompt of its own.
  assert.match(placed.prompt, /The floor is flat and empty\.[^]*Scene: a plain pure white background/)
  assert.doesNotMatch(placed.prompt, /brick loft/)
  assert.match(shotJob(recipe, config, { ...set, scene: 'wet floor' }, standing).recipe.pose!.room!.blend, /The place stays exactly as it is[^]*wet floor\./)
  // High and low angles get their own view of the room.
  assert.ok(shotJob(recipe, config, set, { ...standing, 角度: '俯视' }).recipe.pose?.room)
  // A pair, a switched off size or an unmeasured scene: the picture stays a reference.
  for (const [other, item] of [
    [set, { ...standing, id: 'pair-1' }], [{ ...set, realSize: false }, standing], [{ ...set, sceneImage: { ...scene, space: undefined } }, standing],
  ] as const) {
    const job = shotJob(recipe, config, other, item)
    assert.equal(job.recipe.pose?.room, undefined)
    assert.ok(job.recipe.workflowImages)
  }
})

test('the person is shot on white, then put into the measured place and drawn again', () => {
  const config = comfyConfig('flux2klein_3img')
  const scene = { ...newScene('loft', 'Loft', 'data:,L', 'brick loft'), space: measureRoom(roomPoints(), 1200, 800)! }
  const costume = { id: 'c', 服装名称: '酒红色女衫', 预览图: 'img/c.webp', 缩略图: '', 标签: [] } as unknown as RecipeState['costume']
  const set = { ...group().sets[0], sceneImage: scene }
  const paste = pastePlace({ x: 300, y: 500, width: 600, height: 800 }, { x: 0, y: 0, width: 1200, height: 1600 })!
  for (const framing of [undefined, 'shoes'] as const) {
    const { comfyuiParams } = shotJob({ ...recipe, costume }, config, set, { ...pose('a'), 角度: '正面', framing }).config
    const workflow = withRoomShot(JSON.parse(comfyuiParams.workflowJson), paste, comfyuiParams.portraitNodeId, 'blend', { face: !framing })!
    for (const node of Object.values(workflow)) {
      for (const value of Object.values(node.inputs)) if (Array.isArray(value)) assert.ok(workflow[value[0] as string], `${node.class_type} points at a missing node`)
    }
    assert.deepEqual(referenceOrder(workflow, '118'), framing ? ['114'] : ['114', '12'], 'the montage, then the face when it is in the picture')
    assert.deepEqual(workflow['102'].inputs.image, ['48', 0])
    assert.deepEqual([workflow['123'].inputs.latent_image, workflow['123'].inputs.sigmas], [['122', 0], ['121', 0]], 'drawn from nothing: a start from the montage keeps its white edges')
    const save = Object.values(workflow).find((node) => node.class_type === 'SaveImage')!
    assert.deepEqual(save.inputs.images, ['119', 0], 'the person in the place is saved; a close-up needs no further step')
    assert.deepEqual([workflow['111'].inputs.x, workflow['103'].inputs.width, workflow['126'].inputs.width], [300, 600, 1200])
    // White clothes on white: what is backdrop is read from a green copy of the shot, not from its colors.
    assert.deepEqual([workflow['111'].inputs.mask, workflow['110'].inputs.destination, workflow['110'].inputs.source], [['110', 0], ['163', 0], ['156', 0]])
    assert.deepEqual([workflow['162'].inputs.source, workflow['163'].inputs.destination], [['161', 0], ['1091', 0]], 'the margin counts only when the copy has a green backdrop')
    assert.deepEqual([workflow['110'].inputs.operation, workflow['156'].inputs.operation], ['subtract', 'subtract'], 'only backdrop is taken away')
    assert.deepEqual([workflow['156'].inputs.destination, workflow['156'].inputs.source], [['154', 0], ['166', 0]])
    assert.deepEqual([workflow['166'].inputs.destination, workflow['166'].inputs.source], [['1558', 0], ['165', 0]], 'green clothes are green in the shot too, and nothing dark is backdrop')
    assert.deepEqual([workflow['140'].inputs.image, workflow['145'].inputs.positive, workflow['1531'].inputs.image], [['102', 0], ['143', 0], ['1521', 0]])
    assert.equal(workflow['140'].inputs.megapixels, 0.6)
  }
  const { comfyuiParams } = shotJob({ ...recipe, costume }, config, set, pose('a')).config
  const lit = withRoomShot(JSON.parse(comfyuiParams.workflowJson), paste, comfyuiParams.portraitNodeId, 'blend', { lit: true })!
  assert.deepEqual([lit['111'].inputs.source, lit['127'].inputs.image, lit['1051'].inputs.image, lit['126'].inputs.image], [['1271', 0], ['125', 0], ['1261', 0], ['102', 0]], 'the light changes the person, not the outline')
  assert.equal(withRoomShot({}, paste, '1', 'blend'), null)
  // A close-up shows a part of the person, larger than in the whole shot.
  const near = pastePlace({ x: 300, y: 400, width: 600, height: 800 }, { x: 450, y: 1000, width: 300, height: 400 })!
  assert.deepEqual(near, { to: { x: 0, y: 0, width: 1200, height: 800 }, from: { x: 300, y: 1200, width: 600, height: 400 }, size: 3200 })
  assert.equal(withRoomShot(JSON.parse(comfyuiParams.workflowJson), near, comfyuiParams.portraitNodeId, 'blend')!['140'].inputs.megapixels, 1, 'a detail needs a sharper outline')
  assert.equal(pastePlace({ x: 0, y: 0, width: 30, height: 40 }, { x: 300, y: 0, width: 30, height: 40 }), null)
  assert.match(blendPrompt('photo', { framing: 'shoes' }), /close-up of one person: the picture ends where image 1 ends/)
  assert.doesNotMatch(blendPrompt('photo', { framing: 'legs' }), /from the hips/, 'a named part was drawn twice')
  assert.doesNotMatch(blendPrompt('photo', { framing: 'shoes' }), /face/)
  assert.match(blendPrompt('photo'), /Every arm, hand, leg and foot stays/)
  assert.doesNotMatch(blendPrompt('photo', { framing: 'shoes' }), /Every arm/, 'a detail does not show them all')
  assert.doesNotMatch(blendPrompt('photo', { light: 'low-key picture', dark: true }), /low-key/, 'the pictures are dark already')
  assert.match(blendPrompt('photo', { framing: 'legs' }), /touches the ground at the same places/)
  assert.doesNotMatch(blendPrompt('photo', { framing: 'face' }), /touches the ground/)
  assert.doesNotMatch(blendPrompt('photo'), /rests|under the body/, 'it made standing people sit down')
  assert.match(blendPrompt('photo', { table: true }), /table are whole/)
  assert.doesNotMatch(blendPrompt('photo', { table: true, framing: 'face' }), /table/)
  assert.equal(sitsAtTable('upper80v2_P032_diag'), true)
  assert.equal(sitsAtTable('upper80v2_P049_front'), false, 'the yoga pose is called tabletop')
  assert.equal(bodyPicture('img/upper80v2_P049_low.png'), 'img/full_sexy_P032_low.png')
  assert.equal(bodyPicture('img/upper80v2_P030_low.png'), 'img/upper80v2_P030_low.png')
  assert.match(blendPrompt('photo', { framing: 'close' }), /close-up of one person[^]*face is that of image 2/)
  assert.deepEqual(personCut({ left: 500, right: 700, top: 700, bottom: 1520 }, 1200, 1600), { x: 225, y: 600, width: 750, height: 1000 })
  assert.deepEqual(personCut({ left: 0, right: 1199, top: 0, bottom: 1599 }, 1200, 1600), { x: 0, y: 0, width: 1200, height: 1600 })
})

test('cleanup of a background removes only what was chosen', () => {
  const photo: ScenePhoto = { id: 'p', name: 'Room', url: 'data:,R', aspect: 'landscape', proposals: [] }
  const text = (change: Partial<ScenePhoto>) => sceneJobs({ ...photo, ...change }, 1, comfyConfig('flux2klein_3img'))[0].prompt
  assert.match(text({ cleanup: [] }), /tripods and backdrops stay/)
  assert.doesNotMatch(text({ cleanup: [] }), /clutter|stickers/)
  assert.match(text({ cleanup: ['lights', 'clutter', 'text'] }), /remove all lamps[^]*remove clutter[^]*remove signs/)
  assert.doesNotMatch(text({ cleanup: ['clutter'] }), /remove all lamps/)
})

test('a chosen view moves the camera around the pose and changes what the prompt says about it', () => {
  const body = { tilt: 10, yaw: 0, min: [-0.3, 0, -0.3], max: [0.3, 1, 0.3] } as Parameters<typeof bodyView>[0]
  const same = bodyView(body, { turn: 0, rise: 0 }), right = bodyView(body, { turn: 30, rise: 20 }), low = bodyView(body, { turn: 0, rise: -30 })
  assert.ok(Math.abs(same.eye[0]) < 1e-9 && same.eye[1] > 0.5)
  assert.ok(right.eye[0] > 0.5 && right.eye[1] > same.eye[1])
  // Never under the floor.
  assert.ok(Math.abs(low.eye[1] - 0.08) < 1e-6)

  const seen = { ...pose('full_single_P001_front'), view: { turn: 30, rise: 20 } }
  assert.match(poseText(seen, 'flux'), /three-quarter view, seen from above$/)
  assert.doesNotMatch(poseText(seen, 'flux'), /front/)
  assert.equal(turnedWords('侧面', { turn: 40, rise: 0 }, 'flux'), '')
  assert.equal(turnedWords('俯视', { turn: 0, rise: -30 }, 'flux'), '')
  assert.ok(!isTurned({ id: 'pair_1', view: { turn: 30, rise: 0 } }) && !isTurned({ id: 'a', view: { turn: 0, rise: 0 } }))

  // Only ComfyUI can turn the picture of the pose.
  const set = { ...group().sets[0], poses: [seen] }
  const comfy = { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui' as const, comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams('flux2klein_3img') } }
  assert.deepEqual(shotJob(recipe, comfy, set, seen).recipe.pose!.view, seen.view)
  assert.ok(!shotJob(recipe, comfy, set, seen).recipe.pose!.adultBody)
  assert.equal(shotJob(recipe, withKey('gemini'), set, seen).recipe.pose!.view, undefined)

  const all = setAllViews(patchSet(group(), 's', { poses: [{ ...pose('a'), view: { turn: 5, rise: 5, url: 'data:,a' } }, pose('b')] }), 's', { turn: 5, rise: 5, url: 'data:,a' })
  assert.deepEqual(all.sets[0].poses.map((item) => item.view), [{ turn: 5, rise: 5, url: 'data:,a' }, { turn: 5, rise: 5 }])
  assert.equal(setAllViews(all, 's').sets[0].poses[1].view, undefined)
})

test('a room from another camera: same place, new height, gaps where the picture shows nothing', () => {
  const room = measureRoom(roomPoints(), 1200, 800)!
  const body = { tilt: 0, yaw: 0, min: [-0.25, 0, -0.15], max: [0.25, 1.7, 0.15] } as Parameters<typeof steepCamera>[3]
  const spot = { x: 0.4, z: -3 }
  const high = steepCamera(room, '俯视', spot, body), low = steepCamera(room, '仰视', spot, body)
  assert.ok(high.eye[1] > room.eye + 0.5 && high.eye[1] < room.top && high.axes[2][1] > 0.2)
  assert.ok(low.eye[1] < 0.5 && low.eye[1] >= 0.3 && low.axes[2][1] < 0)
  // Both stay on the line between the person and the first camera.
  for (const { eye } of [high, low]) assert.ok(Math.abs(eye[0] * spot.z - eye[2] * spot.x) < 1e-9)
  // A chosen view goes on from there, or from the height of the first camera, to the right of the person.
  const turned = steepCamera(room, '正面', spot, body, { turn: 40, rise: 0 }), offset = [turned.eye[0] - spot.x, turned.eye[2] - spot.z]
  assert.ok(Math.abs((Math.atan2(offset[0], offset[1]) - Math.atan2(-spot.x, -spot.z)) * 180 / Math.PI - 40) < 1e-6)
  assert.ok(Math.abs(turned.eye[1] - room.eye) < 0.3)
  assert.ok(steepCamera(room, '仰视', spot, body, { turn: 0, rise: 30 }).eye[1] > low.eye[1])
  // The body sees the camera straight in front, at the same height and distance.
  const seen = seenFrom(body, spot, high)
  assert.ok(Math.abs(seen.eye[0]) < 1e-9 && Math.abs(seen.eye[1] - high.eye[1]) < 1e-9)
  assert.ok(Math.abs(seen.eye[2] - Math.hypot(high.eye[0] - spot.x, high.eye[2] - spot.z)) < 1e-9)

  // A floor patch, red on the left and blue on the right, as the first camera sees it.
  const level = { ...room, width: 100, height: 100, focal: 100, eye: 1, up: [0, 1, 0] as [number, number, number] }
  const picture = { data: new Uint8ClampedArray(100 * 100 * 4), width: 100, height: 100 }
  for (let i = 0; i < 10000; i++) picture.data.set(i % 100 < 50 ? [200, 0, 0, 255] : [0, 0, 200, 255], i * 4)
  const mesh = { positions: new Float32Array([-1, -1, -2.5, 1, -1, -2.5, 1, -1, -4, -1, -1, -4]), triangles: new Uint32Array([0, 1, 2, 0, 2, 3]) }
  const same = redrawRoom(mesh, picture, level, { eye: [0, 1, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], fov: (2 * Math.atan(0.5) * 180) / Math.PI }, 100, 100)
  const at = (image: typeof same, x: number, y: number) => [...image.data.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 4)]
  assert.deepEqual([at(same, 30, 80), at(same, 70, 80), at(same, 50, 20)], [[200, 0, 0, 255], [0, 0, 200, 255], [0, 0, 0, 0]])
  const down = redrawRoom(mesh, picture, level, steepCamera({ ...level, top: 3 }, '俯视', { x: 0, z: -3 }, body), 100, 100)
  // Seen from above, the patch is still red on the left and blue on the right.
  const row = Array.from({ length: 100 }, (_, y) => y).filter((y) => at(down, 45, y)[3])
  assert.ok(row.length > 5 && row.every((y) => at(down, 45, y)[0] === 200 && at(down, 55, y)[2] === 200))
  // Boards 14 cm wide that lie at a slant and get darker to the back: the repeat has to follow their joints.
  const joint = (x: number, z: number) => { const across = (((x - z * 0.2) % 0.14) + 0.14) % 0.14; return Math.min(across, 0.14 - across) }
  const boards = findRepeat((x, z, to, i) => { const v = (joint(x, z) < 0.012 ? 60 : 190) * (1 + z * 0.05); to.set([v, v, v, 255], i); return true }, -1, 1)!
  assert.ok(joint(boards.x, boards.z) < 0.012, `moved by ${boards.x}, ${boards.z}`)
  assert.ok(boards.gain[0] > 1.01 && boards.gain[0] < 1.15, 'the part from the back is made as bright')
  assert.equal(findRepeat(() => false, -1, 1), null)
  // The first camera is tilted here. A small patch of the floor still lands where the new camera sees that place.
  const up = [0.1, 0.98, 0.17].map((value) => value / Math.hypot(0.1, 0.98, 0.17)) as [number, number, number]
  const seenByFirst = ([x, y, z]: number[]) => roomAxes(up).map((axis) => axis[0] * x + axis[1] * (y - 1.3) + axis[2] * z)
  const place = [0.3, 0, -3], small = [[-0.03, -0.03], [0.03, -0.03], [0, 0.06]].flatMap(([x, z]) => seenByFirst([place[0] + x, 0, place[2] - z]))
  const drawn = redrawRoom({ positions: new Float32Array(small), triangles: new Uint32Array([0, 1, 2]) }, picture, { ...level, up, eye: 1.3, free: [], width: 1, height: 1, focal: 10 }, high, 900, 1200)
  const lit = Array.from({ length: 900 * 1200 }, (_, i) => i).filter((i) => drawn.data[i * 4 + 3])
  const mean = [lit.reduce((sum, i) => sum + (i % 900), 0) / lit.length, lit.reduce((sum, i) => sum + Math.floor(i / 900), 0) / lit.length]
  const [sx, sy, sz] = high.axes.map((axis) => axis.reduce((sum, value, i) => sum + value * (place[i] - high.eye[i]), 0))
  const lens = 600 / Math.tan((high.fov * Math.PI) / 360)
  assert.ok(Math.hypot(mean[0] - 450 - (sx / -sz) * lens, mean[1] - 600 + (sy / -sz) * lens) < 3, String(mean))

  const known = knownPixels(same, 1), full = fillGaps(same, known)
  assert.ok(known.reduce((a, b) => a + b, 0) < same.data.filter((value, i) => i % 4 === 3 && value > 0).length)
  assert.ok(full.data.every((value, i) => i % 4 !== 3 || value === 255))
  // A gap takes the colors next to it.
  const sides = { ...picture, data: picture.data.slice() }
  for (let i = 0; i < 10000; i++) if (i >= 4000 && i < 6000) sides.data[i * 4 + 3] = 0
  const closed = fillGaps(sides, knownPixels(sides, 1))
  assert.ok(at(closed, 10, 50)[0] > 150 && at(closed, 10, 50)[2] < 50 && at(closed, 90, 50)[2] > 150)
})

test('uploaded pictures are described by the local model', () => {
  const workflow = describeWorkflow('a.png', 'pose', describeLanguage('en'))
  assert.equal(workflow.model.inputs.clip_name, DESCRIBE_LOADER.file)
  assert.equal(workflow.image.inputs.image, 'a.png')
  assert.deepEqual(workflow.answer.inputs['images.image1'], ['small', 0])
  assert.match(workflow.answer.inputs.prompt, /Answer in English only\.$/)
  assert.match(describeWorkflow('a.png', 'scene', describeLanguage('zh')).answer.inputs.prompt, /简体中文/)
  // The model writes poor Thai.
  assert.equal(describeLanguage('th'), 'en')

  assert.equal(cleanDescription('"Industrial loft, brick walls, no windows, brick walls,\nwooden floor."', 'scene', ', '), 'Industrial loft, brick walls, wooden floor')
  assert.equal(cleanDescription('坐在地上，一腿弯曲，没有鞋子，抬头。', 'pose', '，'), '坐在地上，一腿弯曲，抬头')
  assert.equal(cleanDescription('Northern light, notebook on a desk', 'scene', ', '), 'Northern light, notebook on a desk')
  const long = cleanDescription(Array.from({ length: 80 }, (_, i) => `phrase ${i}`).join(', '), 'scene', ', ')
  assert.ok(long.length <= 300 && /phrase \d+$/.test(long))
  assert.equal(cleanDescription(' . ', 'scene', ', '), '')
  assert.equal(cleanDescription('Long white gloves with lace, white gloves, red boots', 'outfit', ', '), 'Long white gloves with lace, red boots')
  assert.equal(cleanDescription('one leg bent on the ground, one leg bent, looking up', 'pose', ', '), 'one leg bent on the ground, one leg bent, looking up')
})

test('an automatic description never replaces what somebody typed meanwhile', () => {
  const photo = { id: 'a', name: 'a', url: 'a', aspect: 'portrait' as const, proposals: [] }
  assert.equal(withDescription(photo, 'Standing', undefined).hint, 'Standing')
  assert.equal(withDescription({ ...photo, hint: 'my words' }, 'Standing', undefined).hint, 'my words')
  assert.equal(withDescription({ ...photo, hint: 'old' }, 'Standing', 'old').hint, 'Standing')
})

test('choosing a body position replaces the automatic one', () => {
  assert.equal(setBodyPose('Sitting on the floor, one hand on the head', 'Kneeling', ['Standing', 'Kneeling'], ', '), 'Kneeling, one hand on the head')
  assert.equal(setBodyPose('one hand on the head', 'Kneeling', ['Standing', 'Kneeling'], ', '), 'Kneeling, one hand on the head')
})

test('a photo that ends above the feet gets shaded whole figures', () => {
  const checks = JSON.parse(JSON.stringify({ ...posePhotoWorkflow('a.png'), ...lookWorkflow('b.png') }))
  for (const [name, question] of [['feet', /feet of the main person/], ['face', /bounding box of the face/], ['look', /into the camera/]] as const) assert.match(checks[checks[name].inputs.source[0]].inputs.prompt, question)
  assert.match(describeWorkflow('a.png', 'pose', 'en').answer.inputs.prompt, /body pose/, 'the description keeps its own question')

  const photo: PosePhoto = { id: 'p', name: 'Photo', url: 'data:image/png;base64,AA==', aspect: '3:4', proposals: [], hint: 'sitting on the floor' }
  const flux = comfyConfig('flux2klein_3img')
  const [whole] = proposalJobs({ ...photo, cut: true }, 1, flux)
  assert.match(whole.prompt!, /whole body from head to toes/)
  assert.match(whole.prompt!, /sitting on the floor/)
  assert.doesNotMatch(proposalJobs(photo, 1, flux)[0].prompt!, /shop mannequin/)
  assert.equal(proposalJobs({ ...photo, cut: true }, 1, flux, 0, 'My own text')[0].prompt, 'My own text')
})

test('cleaning a room names no furniture that the model could add', () => {
  const scene: ScenePhoto = { id: 's', name: 'Room', url: 'data:image/png;base64,AA==', aspect: '3:4', proposals: [], cleanup: ['clutter'] }
  const prompt = sceneJobs(scene, 1, comfyConfig('flux2klein_3img'))[0].prompt!
  assert.match(prompt, /Add no new objects/)
  assert.doesNotMatch(prompt, /\b(chairs?|sofas?|beds?|desks?|shelves)\b/i)
})

test('a light setup goes into every prompt of the group and leaves with it', () => {
  const flux = comfyConfig('flux2klein_3img')
  const light = groupLight({ id: 'l', name: 'Window', url: '', reading: { ...DEFAULT_LIGHT, backdrop: 'dark' } })!
  assert.equal(groupLight({ id: 'l', name: 'Window', url: '' }), undefined, 'a photo that was not read has no light yet')
  const plain = group().sets[0], set = { ...plain, light }
  const prompt = groupShotPrompt(recipe, flux, set, pose('a'))
  assert.match(prompt, /\nLight: soft daylight from the front left of the picture/)
  assert.match(prompt, /Scene: plain dark gray studio background\./)
  assert.match(prompt, /Style: commercial portrait photography, 85 mm lens, real skin texture and fabric detail\./, 'the style brings no second light')
  assert.match(groupShotPrompt(recipe, { ...flux, stylePreset: 'film' }, set, pose('a')), /Style: 35 mm film photo, light grain, soft warm vintage tones\./)
  const without = groupShotPrompt(recipe, flux, plain, pose('a'))
  assert.doesNotMatch(without, /Light:|\{light\}/)
  assert.match(without, /soft natural light/)

  // An edited prompt from before gets the line after the scene, and one that names the slot loses it without a light.
  const edited = (text: string) => ({ ...set, prompts: { flux: text } })
  assert.match(groupShotPrompt(recipe, flux, edited('A {pose}\nB {scene}\nC'), pose('a')), /^A .*\nB plain dark gray studio background\nLight: soft daylight.*\nC$/)
  assert.match(groupShotPrompt(recipe, flux, edited('A'), pose('a')), /^A\nLight: soft daylight.*$/)
  assert.equal(groupShotPrompt(recipe, flux, { ...edited('A\nLight: {light}.'), light: undefined }, pose('a')), 'A')
  // The prompt of one shot already has its light.
  assert.equal(shotJob(recipe, flux, set, pose('a'), prompt).prompt.match(/Light:/g)?.length, 1)

  const place = { id: 'r', name: 'Room', url: 'data:image/png;base64,AA==' }
  assert.match(groupShotPrompt(recipe, flux, { ...plain, sceneImage: place }, pose('a')), /The light of that place falls on the person/)
  assert.doesNotMatch(groupShotPrompt(recipe, flux, { ...set, sceneImage: place }, pose('a')), /The light of that place falls/)

  // The place stays, but not its light: otherwise a dark setup leaves the room as bright as it was.
  const measured = { ...place, words: 'Bright room, white walls, wooden floor, hanging lamps, soft natural light', space: { width: 90, height: 160 } as never }
  const dark = groupLight({ id: 'd', name: 'Dark', url: '', reading: { ...DEFAULT_LIGHT, source: 'lamp', backdrop: 'dark' } })!
  assert.doesNotMatch(groupShotPrompt(recipe, flux, { ...plain, sceneImage: measured, light: dark }, pose('a')), /Light:/)
  const relit = shotJob(recipe, flux, { ...plain, sceneImage: measured, light: dark }, pose('a')).recipe.pose!.room!.blend
  assert.match(relit, /stays exactly as it is, dim and dark[^]*face is clearly visible/)
  const window = shotJob(recipe, flux, { ...plain, sceneImage: measured, light: { ...dark, reading: DEFAULT_LIGHT } }, pose('a')).recipe.pose!.room!.blend
  assert.match(window, /keeps its walls, ground, objects and camera, but has a new light, the same as on the person\. Light: /)
  assert.doesNotMatch(relit, /studio background/)
  assert.match(groupShotPrompt(recipe, withKey('gemini'), set, pose('a')), /布光：柔和的自然窗光从画面左侧前方照来.*。人物与场景都以此布光为准。/)
})

test('a repaired shot belongs to its original, and neither is repaired twice', () => {
  const shot = { id: 'a', setId: 's', poseId: 'p', poseName: 'Pose', createdAt: 1, provider: 'comfyui', model: 'm', prompt: 'x', favorite: true, fixOf: 'older' } as Shot
  const sharp = repairedShot(shot, 'b', 2)
  assert.deepEqual([sharp.id, sharp.poseId, sharp.fixOf, sharp.favorite, sharp.isNew], ['b', 'p', 'a', true, true])
  assert.equal(canRepair([shot], shot), true)
  assert.equal(canRepair([sharp, shot], shot), false)
  assert.equal(canRepair([sharp, shot], sharp), false)
  // Comparing shows the photo it was made from.
  assert.equal(earlierShot([sharp, shot], sharp), shot)
})
