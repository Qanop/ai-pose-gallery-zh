import assert from 'node:assert/strict'
import test from 'node:test'
import { seenAt, orbit } from '../src/lib/bodyCamera'
import { bodyEnds, JOINT_COLORS } from '../src/lib/bodyFigure'
import { closeUpCut, FRAMINGS, frameCut, framedText, type HeadSpot, isCloseUp, wholeCut, withoutShoes } from '../src/lib/framing'
import { outlineBody, silhouette } from '../src/lib/bodyLines'
import { farthest, withoutHelperLines } from '../src/lib/poseProportions'

/** A standing person of 7.5 heads in a 900 x 1200 card. */
const HEAD = 144
const STANDING: HeadSpot = { x: 450, y: 60 + HEAD / 2, size: HEAD, hips: { x: 450, y: 60 + HEAD * 3.6 } }
const part = (y: number) => 60 + HEAD * y

test('each shot size ends where its name says and shows the whole head', () => {
  const [knees, waist, close, face, top, belt, skirt, legs, shoes] = FRAMINGS.map((framing) => frameCut(framing, STANDING, 900, 1200, 3 / 4))
  for (const cut of [knees, waist, close, face]) {
    assert.ok(cut.y < part(0) && cut.x >= 0 && cut.x + cut.width <= 900)
    assert.ok(Math.abs(cut.width / cut.height - 3 / 4) < 1e-9)
  }
  const ends = (cut: { y: number; height: number }) => cut.y + cut.height
  assert.ok(ends(knees) > part(5) && ends(knees) < part(6.5), 'at the knees')
  assert.ok(ends(waist) > part(3) && ends(waist) < part(4.4), 'at the hips')
  assert.ok(ends(close) > part(1.4) && ends(close) < part(2.6), 'below the shoulders')
  assert.ok(ends(face) > part(1) && ends(face) < part(1.4), 'at the chin')
  assert.ok(top.y > part(0.7) && ends(top) < part(3.4) && belt.y > part(1.5) && ends(belt) < part(4.4), 'only the outfit')
  assert.ok(skirt.y > part(2) && ends(skirt) < part(5.6), 'from the waist to above the knees')
  assert.ok(legs.y > part(2) && legs.y < part(3.3) && ends(legs) > part(7), 'from the hips to the floor')
  assert.ok(shoes.y > part(5) && ends(shoes) > part(7), 'only the feet')
})

test('the cut follows a leaning or lying body and stays inside the picture', () => {
  const lying = frameCut('waist', { x: 150, y: 600, size: 100, hips: { x: 480, y: 620 } }, 900, 1200, 3 / 4)
  assert.ok(lying.x < 110 && lying.x + lying.width > 300)
  const corner = frameCut('close', { x: 880, y: 20, size: 200, hips: { x: 800, y: 500 } }, 900, 1200, 3 / 4)
  assert.deepEqual([corner.x + corner.width, corner.y], [900, 0])
  const large = frameCut('knees', { ...STANDING, size: 400 }, 900, 1000, 3 / 4)
  assert.deepEqual([large.width, large.height, large.y], [750, 1000, 0], 'never larger than the picture')
})

test('legs and shoes follow the feet, also when they are not below the head', () => {
  const sitting: HeadSpot = { x: 200, y: 400, size: 120, hips: { x: 220, y: 800 }, knees: [{ x: 500, y: 620 }, { x: 520, y: 800 }], feet: [{ x: 640, y: 820 }, { x: 800, y: 810, size: 180 }] }
  const legs = frameCut('legs', sitting, 900, 1200, 3 / 4), shoes = frameCut('shoes', sitting, 900, 1200, 3 / 4)
  for (const { x, y } of [sitting.hips, ...sitting.knees!, ...sitting.feet!]) assert.ok(x > legs.x && x < legs.x + legs.width && y > legs.y && y < legs.y + legs.height)
  assert.ok(shoes.x > 400 && shoes.width < legs.width && Math.abs(shoes.width / shoes.height - 3 / 4) < 1e-9)
  const wide = wholeCut(1200, 1200, 3 / 4)
  assert.deepEqual(wide, { x: 0, y: -200, width: 1200, height: 1600 }, 'nothing of a wide picture is lost')
  const inWide = closeUpCut('shoes', sitting, wide, 3 / 4), alone = frameCut('shoes', sitting, 1200, 1200, 3 / 4)
  assert.ok(Math.abs(wide.y + inWide.y * wide.height - alone.y) < 1e-6)
})

test('the feet of a drawing are the parts farthest from the head', () => {
  const width = 90, height = 120, data = new Uint8ClampedArray(width * height * 4).fill(255)
  const dot = (x: number, y: number) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3)
  dot(45, 30); dot(20, 40); dot(30, 110); dot(32, 108); dot(60, 105)
  assert.deepEqual(farthest({ data, width, height }, { x: 45, y: 10 }, 15), [{ x: 30, y: 110 }, { x: 60, y: 105 }])
})

test('a 3D body becomes a line drawing: edges and folds, no shading', () => {
  const width = 60, height = 60, data = new Uint8ClampedArray(width * height * 4)
  // Two surfaces that meet in the middle, one facing the camera and one facing right.
  for (let y = 10; y < 50; y++) for (let x = 10; x < 50; x++) data.set(x < 30 ? [128, 128, 255, 255] : [250, 128, 150, 255], (y * width + x) * 4)
  const lines = outlineBody({ data, width, height }).data, at = (x: number, y: number) => lines[(y * width + x) * 4]
  assert.deepEqual([at(10, 30), at(30, 30), at(20, 30), at(40, 30), at(3, 3)], [36, 36, 255, 255, 255])
  assert.deepEqual([[20, 30], [3, 3]].map(([x, y]) => silhouette({ data, width, height }).data[(y * width + x) * 4]), [255, 0])
})

test('thin gray helper lines leave a drawing, outlines and the head stay', () => {
  const width = 100, height = 1024, data = new Uint8ClampedArray(width * height * 4).fill(255)
  const row = (y: number, value: number) => data.fill(value, y * width * 4, (y + 1) * width * 4)
  row(50, 170); row(500, 20); row(502, 170); row(700, 170)
  const result = withoutHelperLines({ data, width, height }, { x: 50, y: 50, long: 60, short: 60, dx: 0, dy: 1 }).data
  assert.deepEqual([50, 500, 502, 700].map((y) => result[(y * width + 50) * 4]), [170, 20, 170, 255])
})

test('a close-up is a part of the wider picture that is shot first', () => {
  assert.deepEqual(FRAMINGS.filter((framing) => isCloseUp(framing)), ['close', 'face', 'top', 'belt', 'skirt', 'legs', 'shoes'])
  const wide = frameCut('waist', STANDING, 900, 1200, 3 / 4)
  const face = closeUpCut('face', STANDING, wide, 3 / 4), alone = frameCut('face', STANDING, 900, 1200, 3 / 4)
  assert.ok(Math.abs(wide.x + face.x * wide.width - alone.x) < 1e-6)
  assert.ok(Math.abs(wide.y + face.y * wide.height - alone.y) < 1e-6)
  assert.ok(Math.abs(face.height * wide.height - alone.height) < 1e-6)
  const belt = closeUpCut('belt', STANDING, wide, 3 / 4)
  assert.ok(belt.y + belt.height <= 1 + 1e-9)
})

test('the description leaves out what is outside the picture, but keeps closed legs closed', () => {
  const text = 'Sitting on the floor, both legs closed, one hand resting on the knee, both lower legs and feet on the left side of the picture, head turned to the right'
  assert.equal(framedText(text, undefined, 'flux'), text)
  assert.match(framedText(text, 'skirt', 'flux'), /both legs closed.*feet on the left.*from the knees up/)
  assert.match(framedText(text, 'face', 'flux'), /^Sitting on the floor, both legs closed, one hand resting on the knee, head turned to the right, medium shot/)
  assert.equal(framedText(text, 'shoes', 'flux'), text, 'the whole person is shot first')
  assert.match(framedText('坐在地上，双脚在左侧，低头', 'legs', 'default'), /双脚在左侧，景别：商品细节/)
  assert.equal(framedText('坐在地上，双脚在左侧，低头', 'top', 'default'), '坐在地上，景别：服装细节，只拍肩部到腰部的上衣，布料、缝线与扣件清晰')
})

test('closer shots do not mention shoes', () => {
  assert.equal(withoutShoes('White bodice, white thigh-high stockings, white boots'), 'White bodice, white thigh-high stockings')
  assert.equal(withoutShoes('白衬衫、黑色长靴、短裙'), '白衬衫, 短裙')
})

test('head and hips are found when some joints are hidden', () => {
  const box = { min: [-0.3, 0, -0.2] as [number, number, number], max: [0.3, 1.7, 0.2] as [number, number, number] }
  const all = Object.fromEntries(Object.keys(JOINT_COLORS).map((name, i) => [name, [400 + i, 300 + i * 10] as [number, number]]))
  const { earR, earL, nose, eyeR, eyeL, ...hidden } = all
  assert.ok([earR, earL, nose, eyeR, eyeL].every(Boolean))
  assert.ok(bodyEnds(hidden, hidden, box).head.every(Number.isFinite))
  assert.ok(Math.abs(bodyEnds({}, {}, box).head[1] - 1.58) < 1e-9)
})

test('a camera sees the point it looks at in the middle', () => {
  const { x, y, meter } = seenAt(orbit([0, 1, 0], 30, 20, 4, 90), [0, 1, 0], 900, 1200)
  assert.deepEqual([x, y, meter].map((value) => Math.round(value)), [450, 600, 150])
})
