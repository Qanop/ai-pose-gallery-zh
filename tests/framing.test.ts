import assert from 'node:assert/strict'
import test from 'node:test'
import { seenAt, orbit } from '../src/lib/bodyCamera'
import { bodyEnds, JOINT_COLORS } from '../src/lib/bodyFigure'
import { closeUpCut, FRAMINGS, frameCut, framedText, type HeadSpot, isCloseUp, withoutShoes } from '../src/lib/framing'

/** A standing person of 7.5 heads in a 900 x 1200 card. */
const HEAD = 144
const STANDING: HeadSpot = { x: 450, y: 60 + HEAD / 2, size: HEAD, hips: { x: 450, y: 60 + HEAD * 3.6 } }
const part = (y: number) => 60 + HEAD * y

test('each shot size ends where its name says and shows the whole head', () => {
  const [knees, waist, close, face, top, belt, skirt] = FRAMINGS.map((framing) => frameCut(framing, STANDING, 900, 1200, 3 / 4))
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
})

test('the cut follows a leaning or lying body and stays inside the picture', () => {
  const lying = frameCut('waist', { x: 150, y: 600, size: 100, hips: { x: 480, y: 620 } }, 900, 1200, 3 / 4)
  assert.ok(lying.x < 110 && lying.x + lying.width > 300)
  const corner = frameCut('close', { x: 880, y: 20, size: 200, hips: { x: 800, y: 500 } }, 900, 1200, 3 / 4)
  assert.deepEqual([corner.x + corner.width, corner.y], [900, 0])
  const large = frameCut('knees', { ...STANDING, size: 400 }, 900, 1000, 3 / 4)
  assert.deepEqual([large.width, large.height, large.y], [750, 1000, 0], 'never larger than the picture')
})

test('a close-up is a part of the wider picture that is shot first', () => {
  assert.deepEqual(FRAMINGS.filter((framing) => isCloseUp(framing)), ['close', 'face', 'top', 'belt', 'skirt'])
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
