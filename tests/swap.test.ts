import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { dot, type Vec3 } from '../src/lib/bodyCamera'
import type { RoomMesh, RoomSpace } from '../src/lib/room'
import { roomAxes } from '../src/lib/room'
import type { Pixels } from '../src/lib/roomCamera'
import { adjustCamera, lookDown, photoView, swapCamera } from '../src/lib/swapCamera'
import { montage, readScreen, resizeMask, restorePerson, sameShape, screenFor } from '../src/lib/swapPicture'
import { coverPlace, isCropped, joinWords, NO_ADJUST, PLACE_CHANGES, PLACE_IDEAS, SAME_PERSON, type SwapPlan, swapPrompt, swapStarts } from '../src/lib/swapPlan'

const W = 90, H = 120
const paint = (color: (x: number, y: number) => number[], width = W, height = H): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...color(x, y), 255], (y * width + x) * 4)
  return { data, width, height }
}
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]
/** A person: a striped rectangle in the middle that stands above the lower edge. */
const inPerson = (x: number, y: number) => x >= 30 && x < 60 && y >= 20 && y < 105
const stripes = (x: number, y: number) => (Math.floor((x + y) / 5) % 2 ? [180, 120, 90] : [90, 60, 50])
const photo = paint((x, y) => (inPerson(x, y) ? stripes(x, y) : [120, 125, 130]))
const greenCopy = paint((x, y) => (inPerson(x, y) ? stripes(x, y) : [10, y > 100 ? 120 : 250, 12]))

test('the person is read from the copy with the plain screen, shadows and dirt are not', () => {
  const mask = readScreen(paint((x, y) => (x > 4 && x < 7 && y > 4 && y < 7 ? [200, 200, 200] : at(greenCopy, x, y))), 'green')!
  assert.ok(mask.data[60 * W + 45] > 0.98)
  assert.ok(mask.data[110 * W + 45] < 0.02, 'a dark green shadow is screen')
  assert.ok(mask.data[5 * W + 5] < 0.05, 'a small spot is dirt')
  assert.equal(readScreen(paint(() => [10, 250, 12]), 'green'), null, 'nobody')
  assert.equal(readScreen(photo, 'green'), null, 'no screen')
  assert.equal(isCropped(mask), false)
  assert.equal(isCropped(readScreen(paint((x, y) => (x >= 30 && x < 60 && y >= 20 ? stripes(x, y) : [10, 250, 12])), 'green')!), true)
})

test('green clothes get another screen', () => {
  assert.equal(screenFor(photo), 'green')
  assert.equal(screenFor(paint((x, y) => (inPerson(x, y) ? [30, 160, 40] : [120, 125, 130]))), 'magenta')
})

test('the person of the result is the photo, the place is the drawing', () => {
  const mask = readScreen(greenCopy, 'green')!
  const drawn = paint((x, y) => (inPerson(x, y) ? stripes(x, y).map((v) => v * 0.9 + 20) : [30, 60, 200]))
  const plain = restorePerson(photo, drawn, mask, 0)
  for (const [x, y] of [[45, 60], [40, 40], [50, 90]]) at(plain, x, y).forEach((v, k) => assert.ok(Math.abs(v - at(photo, x, y)[k]) <= 1))
  assert.deepEqual(at(plain, 5, 5), [30, 60, 200])
  assert.deepEqual(at(montage(photo, mask, [128, 128, 128]), 5, 5), [128, 128, 128])
})

test('the light of the new place falls on the person as far as asked', () => {
  const mask = readScreen(greenCopy, 'green')!
  const warm = paint((x, y) => (inPerson(x, y) ? [Math.min(255, stripes(x, y)[0] * 1.3), stripes(x, y)[1], stripes(x, y)[2] * 0.7] : [30, 60, 200]))
  const [none, all] = [0, 1].map((light) => at(restorePerson(photo, warm, mask, light), 45, 60))
  assert.ok(all[0] > none[0] + 5 && all[2] < none[2] - 5)
})

test('a moved person is noticed, other light is not', () => {
  const mask = readScreen(greenCopy, 'green')!
  assert.ok(sameShape(photo, paint((x, y) => (inPerson(x, y) ? stripes(x, y).map((v) => v * 0.6) : [0, 0, 0])), mask) > SAME_PERSON)
  assert.ok(sameShape(photo, paint((x, y) => (inPerson(x - 5, y) ? stripes(x - 5, y) : [0, 0, 0])), mask) < SAME_PERSON)
})

test('a mask keeps its size and values when it is enlarged', () => {
  const mask = readScreen(greenCopy, 'green')!
  const large = resizeMask(mask, W * 3, H * 3)
  assert.ok(large.data[180 * W * 3 + 135] > 0.98 && large.data[10 * W * 3 + 10] < 0.02)
})

/** A wide floor 1.5 m below a level camera, and a person 3 m in front of it. */
function measured(tilt = 0): RoomMesh {
  const up: Vec3 = [0, Math.cos(tilt), Math.sin(tilt)]
  const [right, high, back] = roomAxes(up)
  const points: number[] = []
  const see = (x: number, y: number, z: number) => {
    // From room to camera coordinates: the axes hold the camera directions in the room.
    const p: Vec3 = [x, y - 1.5, z], c = [right, high, back].map((axis) => dot(axis, p))
    const lens = Math.tan(Math.PI / 6)
    if (c[2] < 0 && Math.abs(c[1] / c[2]) <= lens && Math.abs(c[0] / c[2]) <= lens * (W / H)) points.push(...c)
  }
  for (let x = -3; x <= 3; x += 0.05) for (let z = -8; z <= -0.5; z += 0.05) if (Math.abs(x) > 0.4 || z > -2.9) see(x, 0, z)
  for (let x = -0.25; x <= 0.25; x += 0.02) for (let y = 0; y <= 1.7; y += 0.02) see(x, y, -3)
  return { positions: Float32Array.from(points), triangles: new Uint32Array() }
}
const standing = { data: Float32Array.from({ length: W * H }, (_, i) => { const x = i % W, y = Math.floor(i / W), m = H / 2 / Math.tan(Math.PI / 6) / 3; return Math.abs(x - W / 2) < 0.25 * m && y > H / 2 - 0.2 * m && y < H / 2 + 1.5 * m ? 1 : 0 }), width: W, height: H }

test('the camera of a photo is found from its floor', () => {
  const view = photoView(measured(), standing)!
  assert.equal(view.measured, true)
  assert.ok(Math.abs(view.eye - 1.5) < 0.12, `${view.eye}`)
  assert.ok(Math.abs(view.person.z + 3) < 0.15)
  assert.ok(Math.abs(view.fov - 60) < 3)
})

const place: RoomSpace = { width: 400, height: 300, focal: 300, eye: 1.4, up: [0, 1, 0], depth: 6, top: 2.6, free: [[-1, -2], [0, -3], [1, -4]] }

test('the new place is seen from the height and distance of the photo', () => {
  const view = { eye: 1.1, up: [0, 1, 0] as Vec3, fov: 40, person: { x: 0, z: -3 }, measured: true }
  const camera = swapCamera(place, view)
  assert.deepEqual(camera.eye.map((v) => Math.round(v * 100) / 100), [0, 1.1, 0])
  assert.equal(camera.fov, 40)
  assert.ok(swapCamera(place, { ...view, eye: 9 }).eye[1] < place.top)
})

test('changes by hand move the camera, and walking around keeps the person in front', () => {
  const view = { eye: 1.1, up: [0, 1, 0] as Vec3, fov: 40, person: { x: 0.2, z: -3 }, measured: true }
  const camera = swapCamera(place, view)
  const still = adjustCamera(camera, view.person, NO_ADJUST)
  for (const [i, v] of [...still.eye, ...still.axes.flat()].entries()) assert.ok(Math.abs(v - [...camera.eye, ...camera.axes.flat()][i]) < 1e-9)
  assert.ok(Math.abs(lookDown(adjustCamera(camera, view.person, { ...NO_ADJUST, tilt: 12 })) - 12) < 0.01)
  const turned = adjustCamera(camera, view.person, { ...NO_ADJUST, turn: 30 })
  const spot: Vec3 = [camera.eye[0] + 0.2 - turned.eye[0], 0, camera.eye[2] - 3 - turned.eye[2]]
  assert.ok(Math.abs(dot(turned.axes[0], spot) - 0.2) < 1e-6 && Math.abs(dot(turned.axes[2], spot) + 3) < 1e-6)
  assert.ok(adjustCamera(camera, view.person, { ...NO_ADJUST, distance: 1 }).eye[2] > camera.eye[2] + 0.99)
  for (const axis of turned.axes) assert.ok(Math.abs(dot(axis, axis) - 1) < 1e-6)
})

test('a place without measurements covers the photo without being stretched', () => {
  const wide = paint((x) => [x < 100 ? 255 : 0, 0, 0], 200, 100)
  const cover = coverPlace(wide, 60, 80, NO_ADJUST)
  assert.deepEqual([cover.width, cover.height], [60, 80])
  assert.ok(at(cover, 10, 40)[0] > 200 && at(cover, 50, 40)[0] < 50)
  assert.ok(at(coverPlace(wide, 60, 80, { ...NO_ADJUST, side: -1.5 }), 50, 40)[0] > 200)
})

test('every prompt keeps the person and names the place', () => {
  const adjust = NO_ADJUST
  const plans: SwapPlan[] = [{ from: 'scene', scene: { id: 'a', name: 'A' }, words: 'snowy', adjust }, { from: 'words', words: 'snowy' }, { from: 'same', words: 'snowy' }]
  for (const plan of plans) for (const cropped of [true, false]) for (const start of swapStarts(plan, cropped)) {
    const prompt = swapPrompt(plan, start)
    assert.match(prompt, /The person stays exactly the same: same pose/)
    assert.match(prompt, /snowy/)
  }
  assert.match(swapPrompt({ ...plans[0], words: '' } as SwapPlan, 'place'), /lamps, colors and camera/)
  assert.equal(swapStarts(plans[1], true)[0], 'photo')
  assert.equal(joinWords(['tidy', 'sunny'], ' a candle. '), `${PLACE_CHANGES[0].words}, ${PLACE_CHANGES.find(({ id }) => id === 'tidy')!.words}, a candle`)
})

test('every idea has its picture', () => {
  for (const { id } of PLACE_IDEAS) assert.ok(existsSync(new URL(`../img/place/${id}.webp`, import.meta.url)), id)
})
