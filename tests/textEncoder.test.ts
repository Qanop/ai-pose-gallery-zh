import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proposalConfig } from '../src/lib/photoshoot'
import { encoderFile, encoderFor, encodersFor, withEncoder } from '../src/lib/textEncoder'
import { withLoras } from '../src/lib/loras'
import { comfyPresetParams } from '../src/services/aiGenerator'
import { KLEIN } from '../src/services/swapPlace'
import { DEFAULT_API_CONFIG } from '../src/store/studioConfig'

const OWN = 'qwen_3_4b_fp4_flux2.safetensors'
const GGUF = 'qwen3-4b-abl-q4_0.gguf'
const MODEL = 'flux-2-klein-4b-fp8.safetensors'

test('a GGUF encoder takes the place of the normal one with its own loader', () => {
  assert.equal(encoderFile(KLEIN), OWN)
  const before = JSON.parse(KLEIN)
  const after = JSON.parse(withEncoder(KLEIN, GGUF))
  assert.equal(after['5'].class_type, 'CLIPLoaderGGUF')
  assert.deepEqual(after['5'].inputs, { clip_name: GGUF, type: 'flux2' })
  // Everything else stays as it was.
  assert.deepEqual({ ...after, 5: null }, { ...before, 5: null })
})

test('a safetensors encoder keeps the normal loader, also after a GGUF one', () => {
  const back = JSON.parse(withEncoder(withEncoder(KLEIN, GGUF), 'qwen_3_4b.safetensors'))
  assert.equal(back['5'].class_type, 'CLIPLoader')
  assert.equal(back['5'].inputs.clip_name, 'qwen_3_4b.safetensors')
})

test('without a choice the workflow stays as it is', () => {
  assert.equal(withEncoder(KLEIN, ''), KLEIN)
  assert.equal(withEncoder(KLEIN, OWN), KLEIN)
  const other = '{"1":{"class_type":"SaveImage","inputs":{}}}'
  assert.equal(withEncoder(other, GGUF), other)
})

test('the choice belongs to one model and works together with LoRAs', () => {
  assert.equal(encoderFor(KLEIN, { [MODEL]: GGUF }), GGUF)
  assert.equal(encoderFor(KLEIN, { 'z_image.safetensors': GGUF }), '')
  const both = JSON.parse(withEncoder(withLoras(KLEIN, [{ file: 'a.safetensors', strength: 1 }]), GGUF))
  assert.equal(both['5'].class_type, 'CLIPLoaderGGUF')
  assert.ok(Object.values<any>(both).some((node) => node.class_type === 'LoraLoaderModelOnly'))
})

test('only encoders of the same family are offered', () => {
  const files = ['clip_l.safetensors', 'qwen3vl_4b_fp8_scaled.safetensors', 'qwen_3_4b.safetensors', 'sub\\Qwen3-4B-UD-Q4_K_XL.gguf', GGUF, 'qwen_3_8b_fp8mixed.safetensors', 'qwen_2.5_vl_7b_fp8_scaled.safetensors']
  assert.deepEqual(encodersFor(OWN, files), ['qwen_3_4b.safetensors', 'sub\\Qwen3-4B-UD-Q4_K_XL.gguf', GGUF])
  assert.deepEqual(encodersFor('clip_l.safetensors', files), files)
})

test('mannequin proposals stay with the normal encoder', () => {
  const config = { ...DEFAULT_API_CONFIG, activeProvider: 'comfyui' as const, comfyuiParams: { ...DEFAULT_API_CONFIG.comfyuiParams, ...comfyPresetParams('flux2klein_3img'), encoders: { [MODEL]: GGUF } } }
  assert.equal(proposalConfig(config, 'portrait').comfyuiParams.encoders, undefined)
})
