import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blendMasked, cutBox, followColors, maskIn, partBox, pastePart, softBorder } from '../src/lib/editPicture'
import { fixPrompt, MAGIC_IDEAS, magicPrompt, placedMagicPrompt } from '../src/lib/editPrompts'
import { type EditPhoto, type EditStep, redoTo, stepOf, undoTo, unused, withoutStep, withStep } from '../src/lib/editSteps'
import { EFFECT_LOOKS, EFFECTS, gather, IN_FRONT, newEffect, scatter } from '../src/lib/effects'
import { frameBox } from '../src/lib/frame'
import type { Pixels } from '../src/lib/roomCamera'
import { angledCamera, fovOf, lensFrame, lensOf, type PhotoSpace, SAME_ANGLE, type ShootAngle } from '../src/lib/shootAngle'
import { LAMP_PLACES, type Lamp, LIGHT_LOOKS, newLamp, NO_LIGHT, relight } from '../src/lib/studioLight'
import type { Mask } from '../src/lib/swapPicture'

const paint = (width: number, height: number, color: (x: number, y: number) => number[]): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...color(x, y), 255], (y * width + x) * 4)
  return { data, width, height }
}
const cover = (width: number, height: number, inside: (x: number, y: number) => boolean): Mask => ({ data: Float32Array.from({ length: width * height }, (_, i) => (inside(i % width, Math.floor(i / width)) ? 1 : 0)), width, height })
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]
const close = (a: number[], b: number[], most: number) => a.every((v, k) => Math.abs(v - b[k]) <= most)

const photo = paint(200, 300, (x, y) => [x, y / 2, 90])
const spot = cover(100, 150, (x, y) => x > 40 && x < 55 && y > 60 && y < 80)

test('a fix changes only the painted area, whatever the model did to the rest of its part', () => {
  const mask = softBorder(spot), box = partBox(mask, 200, 300)!
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 200 && box.y + box.height <= 300)
  assert.ok(box.width > 60 && box.height > 60, 'the surroundings are in the part')
  const drawn = paint(box.width, box.height, () => [255, 0, 0])
  const made = pastePart(photo, drawn, box, mask)
  assert.deepEqual(at(made, 10, 10), at(photo, 10, 10))
  assert.deepEqual(at(made, 95, 100), at(photo, 95, 100), 'outside of the brush, inside of the part')
  assert.ok(at(made, 95, 140)[0] > 180)
  assert.equal(partBox(cover(10, 10, () => false), 200, 300), null)
})

test('a part that only became brighter is brought back to the light of the photo', () => {
  const mask = softBorder(spot), box = partBox(mask, 200, 300)!, part = cutBox(photo, box)
  const brighter: Pixels = { ...part, data: part.data.map((v, i) => (i % 4 === 3 ? v : v * 1.15)) }
  assert.ok(close(at(pastePart(photo, brighter, box, mask), 95, 140), at(photo, 95, 140), 4))
})

test('masks of another size fit the photo', () => {
  const inside = maskIn(spot, { x: 80, y: 120, width: 40, height: 40 }, 200, 300)
  assert.ok(inside.data[20 * 40 + 15] > 0.9 && inside.data[0] < 0.1)
  assert.deepEqual(at(blendMasked(photo, paint(200, 300, () => [0, 255, 0]), spot), 95, 140), [0, 255, 0])
})

test('an extended photo carries its colors on into the drawn part', () => {
  const known = Uint8Array.from({ length: 240 * 120 }, (_, i) => (i % 240 >= 60 && i % 240 < 180 ? 1 : 0))
  const picture = paint(240, 120, (x) => (x >= 60 && x < 180 ? [100, 120, 140] : [0, 0, 0]))
  const made = followColors(paint(240, 120, () => [118, 120, 128]), picture, known)
  for (const x of [5, 120, 235]) assert.ok(close(at(made, x, 60), [100, 120, 140], 2), String(at(made, x, 60)))
})

test('the frame is cut from the photo or lies around it', () => {
  const cut = frameBox({ shape: '1:1', extend: false, zoom: 100, x: 0.5, y: 0 }, 200, 300)
  assert.deepEqual(cut, { x: 0, y: 0, width: 200, height: 200 })
  const close2 = frameBox({ shape: 'same', extend: false, zoom: 200, x: 1, y: 1 }, 200, 300)
  assert.deepEqual(close2, { x: 100, y: 150, width: 100, height: 150 })
  const wide = frameBox({ shape: '16:9', extend: true, zoom: 0, x: 0.5, y: 0.5 }, 200, 300)
  assert.ok(wide.height === 300 && wide.width === 533 && wide.x < 0 && wide.x + wide.width >= 200)
  const free = frameBox({ shape: 'same', extend: true, zoom: 20, x: 0.5, y: 0.5 }, 200, 300)
  assert.ok(free.x < 0 && free.y < 0 && free.width === 280)
})

const step = (id: string, from?: string, cut = 'a', surfaces = 'a'): EditStep => ({ id, kind: from ? 'fix' : 'photo', name: id, width: 1, height: 1, from, cut, surfaces, version: 0 })
const start: EditPhoto = { id: 'a', name: '', steps: [step('a')], current: 'a' }

test('steps follow each other, and going back starts another way', () => {
  const two = withStep(withStep(start, step('b', 'a')), step('c', 'b'))
  assert.equal(stepOf(two).id, 'c')
  assert.equal(undoTo(two), 'b')
  assert.equal(redoTo({ ...two, current: 'a' }), 'b')
  const other = withStep({ ...two, current: 'a' }, step('d', 'a'))
  assert.equal(other.steps.length, 4, 'nothing is lost')
  assert.equal(redoTo({ ...other, current: 'a' }), 'd', 'the newest way')
  assert.equal(withStep({ ...two, current: 'a' }, step('e', 'c')).current, 'a', 'somebody opened another step meanwhile')
})

test('a removed step leaves a whole chain, and only its own files go', () => {
  const chain = withStep(withStep(start, step('b', 'a', 'b', 'b')), step('c', 'b', 'b', 'c'))
  const after = withoutStep(chain, 'b')
  assert.equal(after.steps.find(({ id }) => id === 'c')?.from, 'a')
  assert.deepEqual(unused(chain, after, 'cut'), [], 'still used by the later step')
  assert.deepEqual(unused(chain, after, 'surfaces'), ['b'])
  assert.equal(withoutStep(chain, 'a'), chain, 'the photo stays')
  assert.equal(withoutStep(chain, 'c').current, 'b')
})

/** Left half looks to the left, right half to the right, as colors. */
const sides = paint(200, 300, (x) => (x < 100 ? [30, 128, 200] : [226, 128, 200]))
const gray = paint(200, 300, () => [120, 120, 120])

test('a lamp lights the side that looks at it', () => {
  const from = (side: number) => relight(gray, sides, null, { ...NO_LIGHT, lamps: [{ id: 'a', side, height: 10, power: 100, color: '#ffffff', soft: 50 }], person: 40, place: 40 })
  const left = from(-70), right = from(70)
  assert.ok(at(left, 40, 150)[0] > at(left, 160, 150)[0] + 20)
  assert.ok(at(right, 160, 150)[0] > at(right, 40, 150)[0] + 20)
  assert.ok(close(at(relight(gray, sides, null, NO_LIGHT), 40, 150), [120, 120, 120], 3), 'without a lamp the photo stays')
})

test('the looks keep the picture visible', () => {
  for (const { id, light } of LIGHT_LOOKS) {
    const { data } = relight(gray, sides, cover(200, 300, (x) => x > 60 && x < 140), light)
    const mean = data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / (data.length * 0.75)
    assert.ok(mean > 25 && mean < 235, `${id}: ${mean}`)
  }
})

test('effects are the same for the same seed and more with more strength', () => {
  const snow = newEffect('snow')
  assert.deepEqual(scatter(snow), scatter(snow))
  assert.notDeepEqual(scatter(snow), scatter({ ...snow, seed: 2 }))
  assert.ok(scatter({ ...snow, amount: 100 }).length > scatter({ ...snow, amount: 20 }).length)
  assert.equal(scatter(newEffect('haze')).length, 0)
  for (const { effects } of EFFECT_LOOKS) { assert.ok(effects.every(({ id }) => EFFECTS[id])); assert.equal(new Set(effects.map(({ id }) => id)).size, effects.length) }
})

test('the words for the model name the change once and protect the rest', () => {
  for (const kind of ['remove', 'change', 'repair'] as const) for (const brushed of [true, false]) assert.match(fixPrompt(kind, 'a lamp.', brushed), /People stay dressed\./)
  assert.match(fixPrompt('remove', '', true), /magenta/)
  assert.doesNotMatch(fixPrompt('remove', 'the lamp', false), /magenta/)
  assert.match(magicPrompt(MAGIC_IDEAS[0].words), /stays exactly the same/)
})

test('several lamps add up, and one behind the person lights only their outline', () => {
  const round = paint(200, 300, (x) => (x < 75 ? [30, 128, 200] : x > 125 ? [226, 128, 200] : [128, 128, 255]))
  const person = cover(200, 300, (x) => x > 60 && x < 140), dark = { ...NO_LIGHT, person: 30, place: 30 }
  const lit = (...lamps: Lamp[]) => relight(gray, round, person, { ...dark, lamps })
  const [front, back] = ['front', 'back'].map((id) => newLamp(LAMP_PLACES.find((place) => place.id === id)!))
  const sum = ({ data }: Pixels) => data.reduce((all, v) => all + v, 0)
  assert.ok(sum(lit(front)) > sum(lit()) && sum(lit(front, back)) > sum(lit(front)))
  const behind = lit({ ...back, side: 180 }), none = lit()
  assert.ok(close(at(behind, 100, 150), at(none, 100, 150), 6), 'the middle of the person stays dark')
  assert.ok(at(behind, 64, 150)[0] > at(none, 64, 150)[0] + 15 && at(behind, 135, 150)[0] > at(none, 135, 150)[0] + 15, 'both outlines are lit')
  assert.notEqual(newLamp(LAMP_PLACES[0]).id, newLamp(LAMP_PLACES[0]).id)
})

const space: PhotoSpace = { room: { width: 200, height: 300, focal: 300 / 2 / Math.tan((fovOf(35, 200 / 300) * Math.PI) / 360), up: [0, 1, 0], eye: 1.4, depth: 6, top: 3, free: [[0, -3]] }, center: [0, 0.9, -3], lens: 35 }
const angle = (next: Partial<ShootAngle>): ShootAngle => ({ ...SAME_ANGLE, ...next })

test('the camera walks around the person and keeps its distance', () => {
  const far = ({ eye }: { eye: number[] }) => Math.hypot(...eye.map((v, k) => v - space.center[k]))
  const first = angledCamera(space, SAME_ANGLE, 2 / 3)
  assert.ok(close(first.eye, [0, 1.4, 0], 1e-6))
  const right = angledCamera(space, angle({ turn: 40 }), 2 / 3), high = angledCamera(space, angle({ rise: 30 }), 2 / 3)
  assert.ok(right.eye[0] > 1 && Math.abs(far(right) - far(first)) < 1e-6)
  assert.ok(high.eye[1] > 2.4 && Math.abs(far(high) - far(first)) < 1e-6)
  assert.ok(angledCamera(space, angle({ rise: -30 }), 2 / 3).eye[1] >= 0.1, 'never under the floor')
  const long = angledCamera(space, angle({ lens: 70, follow: true }), 2 / 3)
  assert.ok(long.eye[2] > 2.5, 'a long lens steps back')
  assert.ok(Math.abs(lensOf(fovOf(85, 2 / 3), 2 / 3) - 85) < 1e-6)
})

test('only another lens is a cut of the photo, and the person stays in it', () => {
  const near = lensFrame(space, angle({ lens: 70 }), 200, 300)!, wide = lensFrame(space, angle({ lens: 24 }), 200, 300)!
  assert.deepEqual([near.width, near.height], [100, 150])
  assert.ok(near.x > 0 && near.y > 0 && near.y + near.height < 300)
  assert.ok(wide.width > 200 && wide.x < 0)
  assert.equal(lensFrame(space, angle({ lens: 70, turn: 5 }), 200, 300), null)
  assert.equal(lensFrame(space, angle({ lens: 70, follow: true }), 200, 300), null)
  assert.ok(lensFrame(space, angle({ lens: 70, lift: 0.2 }), 200, 300)!.y < near.y, 'looks further up')
})

test('pieces of an effect move into the painted cells', () => {
  const grid = 10, bits = scatter(newEffect('snow')).map((bit) => ({ ...bit, near: 0 }))
  const cells = new Uint8Array(100), person = new Uint8Array(100)
  for (const i of [22, 23, 32, 33]) cells[i] = 1
  person[33] = 1
  const placed = gather(bits, cells, grid, person, 1), cellOf = ({ x, y }: { x: number; y: number }) => Math.floor(y * grid) * grid + Math.floor(x * grid)
  assert.ok(placed.length > bits.length * 0.04 && placed.length < bits.length, 'fewer than for the whole photo, more than its share')
  assert.ok(placed.every((bit) => cells[cellOf(bit)] === 1))
  assert.ok(placed.every((bit) => (cellOf(bit) === 33) === (bit.near >= IN_FRONT)), 'in front of the person only where they were painted')
  assert.deepEqual(gather(bits, cells, grid, person, 1), placed)
  assert.deepEqual(gather(bits, new Uint8Array(100), grid, null, 1), [])
})

test('a painted effect is described alone, without a place around the person', () => {
  for (const { label, here } of MAGIC_IDEAS) { assert.ok(here, label); assert.doesNotMatch(here!, /person|behind|around/) }
  const prompt = placedMagicPrompt(MAGIC_IDEAS[2].here!)
  assert.match(prompt, /magenta shape/)
  assert.match(prompt, /People stay dressed/)
})
