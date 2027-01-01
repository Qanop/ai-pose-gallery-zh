import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proposalConfig } from '../src/lib/photoshoot'
import { lorasFor, modelFile, startStrength, strengthTogether, withLoras, withLoraWords } from '../src/lib/loras'
import { CLOSE_UP, poseFirstConfig } from '../src/lib/shotPrompt'
import { comfyPresetParams } from '../src/services/aiGenerator'
import { loraFacts } from '../src/services/comfyLoras'
import { DEFAULT_API_CONFIG } from '../src/store/studioConfig'
import type { ApiConfig, LoraChoice } from '../src/types/gallery'

const flux: ApiConfig = { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui', comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams('flux2klein_3img') } }
const chosen: LoraChoice[] = [
  { file: 'styles\\film.safetensors', strength: 0.8, words: ' filmlook. ' },
  { file: 'dress.safetensors', strength: 1.2, words: 'dressA' },
  { file: 'off.safetensors', strength: 1, on: false, words: 'offword' },
  { file: 'zero.safetensors', strength: 0, words: 'zeroword' },
]
const ofClass = (workflow: Record<string, any>, name: string) => Object.entries(workflow).filter(([, node]) => node.class_type === name)

test('LoRAs sit between the model loader and every node that samples', () => {
  const { workflowJson } = poseFirstConfig(flux, { outfit: true, scene: true, closeUp: 'closer' }).comfyuiParams
  const workflow = JSON.parse(withLoras(workflowJson, chosen))
  const [[loader]] = ofClass(workflow, 'UNETLoader')
  const loras = ofClass(workflow, 'LoraLoaderModelOnly')
  assert.deepEqual(loras.map(([, node]) => [node.inputs.lora_name, node.inputs.strength_model]), [['styles\\film.safetensors', 0.8], ['dress.safetensors', 1.2]])
  assert.deepEqual(loras[0][1].inputs.model, [loader, 0])
  assert.deepEqual(loras[1][1].inputs.model, [loras[0][0], 0])
  const guiders = ofClass(workflow, 'CFGGuider')
  assert.equal(guiders.length, 3)
  for (const [, node] of guiders) assert.deepEqual(node.inputs.model, [loras[1][0], 0])
  assert.equal(workflow[CLOSE_UP.prompt].inputs.text, 'closer')
})

test('without an active LoRA the workflow stays as it is', () => {
  const { workflowJson } = flux.comfyuiParams
  assert.equal(withLoras(workflowJson, []), workflowJson)
  assert.equal(withLoras(workflowJson, chosen.slice(2)), workflowJson)
  assert.equal(withLoras('{"1":{"class_type":"SaveImage","inputs":{}}}', chosen), '{"1":{"class_type":"SaveImage","inputs":{}}}')
})

test('a workflow that already has the LoRA gets its strength, not a second one', () => {
  const once = withLoras(flux.comfyuiParams.workflowJson, chosen)
  const twice = JSON.parse(withLoras(once, [{ ...chosen[0], strength: 0.3 }, { file: 'new.safetensors', strength: 1 }]))
  assert.deepEqual(ofClass(twice, 'LoraLoaderModelOnly').map(([, node]) => [node.inputs.lora_name, node.inputs.strength_model]).sort(), [['dress.safetensors', 1.2], ['new.safetensors', 1], ['styles\\film.safetensors', 0.3]])
  for (const [id, node] of ofClass(twice, 'LoraLoaderModelOnly')) assert.notEqual(node.inputs.model[0], id)
})

test('every built-in workflow takes LoRAs, and each model has its own list', () => {
  for (const preset of ['flux2klein_3img', 'flux2klein_2img', 'qwen2509_3img', 'qwen2509_2img', 'qwen21_3img', 'qwen21_2img'] as const) {
    const { workflowJson } = comfyPresetParams(preset)
    assert.ok(modelFile(workflowJson), preset)
    assert.equal(ofClass(JSON.parse(withLoras(workflowJson, chosen)), 'LoraLoaderModelOnly').filter(([, node]) => node._meta.title.startsWith('LoRA · ')).length, 2, preset)
  }
  const saved = { [modelFile(flux.comfyuiParams.workflowJson)]: chosen }
  assert.equal(lorasFor(flux.comfyuiParams.workflowJson, saved), chosen)
  assert.deepEqual(lorasFor(comfyPresetParams('qwen2509_3img').workflowJson!, saved), [])
})

test('trigger words of active LoRAs come first in the prompt', () => {
  assert.equal(withLoraWords('A photo.', chosen), 'filmlook, dressA.\nA photo.')
  assert.equal(withLoraWords('A photo.', chosen.slice(2)), 'A photo.')
})

test('mannequins, outfits and scenes are made without LoRAs', () => {
  const saved = { ...flux, comfyuiParams: { ...flux.comfyuiParams, loras: { [modelFile(flux.comfyuiParams.workflowJson)]: chosen } } }
  assert.equal(proposalConfig(saved, 'portrait').comfyuiParams.loras, undefined)
  assert.ok(poseFirstConfig(saved, { outfit: true }).comfyuiParams.loras)
})

test('the trainer notes in a file give its model and trigger word', () => {
  assert.deepEqual(loraFacts({ 'modelspec.architecture': 'some-model/lora', ss_tag_frequency: '{"1_x":{"tok":1}}' }), { madeFor: 'some-model/lora', words: 'tok' })
  assert.deepEqual(loraFacts({ ss_base_model_version: 'other', ss_tag_frequency: '{"1_x":{"a":1,"b":2}}' }), { madeFor: 'other', words: '' })
  assert.deepEqual(loraFacts(null), { madeFor: '', words: '' })
})

test('the first LoRA leads, the next ones start lower', () => {
  assert.equal(startStrength([]), 0.5)
  assert.equal(startStrength([{ file: 'off.safetensors', strength: 1, on: false }]), 0.5)
  assert.equal(startStrength([{ file: 'a.safetensors', strength: 0.5 }]), 0.3)
  assert.equal(strengthTogether(chosen), 2)
})
