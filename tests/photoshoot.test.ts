import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GenerationBatch, type BatchProgress, type GenerationOutcome } from '../src/lib/generationBatch'
import {
  activeSet, addPoses, burstBlockers, burstJobs, createSet, customPose, depthJob, EMPTY_PHOTOSHOOT, movePose, photoAspect,
  type PosePhoto, PROPOSAL_FOCUS, proposalConfig, proposalJobs, removeSet, setAllDepth, type Shot,
} from '../src/lib/photoshoot'
import { poseHasDepth, poseImagePath, poseThumbPath, recipeBackup } from '../src/lib/recipeImages'
import { DEFAULT_API_CONFIG } from '../src/store/studioConfig'
import type { ApiConfig, PortraitItem, PoseItem, RecipeState } from '../src/types/gallery'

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
    assert.deepEqual(job.target, { kind: 'shot', setId: 's', poseId: job.recipe.pose!.id })
  }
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
