import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orbit } from '../src/lib/bodyCamera'
import { drawFigure, foldHiddenLeg, headTurn, type Joints, measureFigure, measuredDescription, poseWords, readJoints, turnHead } from '../src/lib/bodyFigure'

/** Read from a real photo: a woman sits on the floor and leans on one arm; the photo ends at the visible knee, so the other leg "stands". */
const PHOTO: Joints = {
  nose: [0.16, 1.51, 0.15], neck: [0.17, 1.41, -0.01], eyeR: [0.13, 1.55, 0.13], eyeL: [0.19, 1.56, 0.13], earR: [0.08, 1.54, 0.03], earL: [0.23, 1.56, 0.03],
  shoulderR: [0.01, 1.37, 0], elbowR: [-0.06, 1.2, 0.12], wristR: [-0.1, 1.09, 0.4], shoulderL: [0.32, 1.36, -0.07], elbowL: [0.42, 1.12, -0.02], wristL: [0.47, 0.9, 0.07],
  hipR: [-0.08, 0.95, 0.03], kneeR: [-0.05, 0.96, 0.4], ankleR: [-0.25, 0.72, 0.29], hipL: [0.06, 0.88, 0], kneeL: [0.04, 0.57, 0.2], ankleL: [-0.11, 0.28, 0.14],
}
const between = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]))

test('the leg outside the photo is put next to the visible one, on the floor', () => {
  const joints = foldHiddenLeg(PHOTO, true)!
  assert.ok(between(joints.kneeR, joints.kneeL) < 0.2, 'knees together')
  assert.ok(between(joints.ankleR, joints.ankleL) < 0.25, 'feet together')
  const floor = Math.min(PHOTO.hipR[1], PHOTO.hipL[1]) - 0.09
  for (const name of ['kneeR', 'kneeL', 'ankleR', 'ankleL'] as const) assert.ok(joints[name][1] >= floor && joints[name][1] < floor + 0.25, `${name} on the floor`)
  for (const side of ['R', 'L'] as const) assert.ok(joints[`ankle${side}`][0] < joints[`hip${side}`][0] - 0.12, 'both lower legs on the side of the visible one')
  assert.ok(Math.abs(between(joints.kneeR, joints.ankleR) - between(PHOTO.kneeR, PHOTO.ankleR)) < 0.03, 'the lower leg keeps its length')
  for (const name of ['nose', 'shoulderR', 'wristL', 'hipL'] as const) assert.deepEqual(joints[name], PHOTO[name], 'the visible body stays')
})

test('on a chair lower legs hang, and without a visible thigh there is no guess', () => {
  const chair = foldHiddenLeg(PHOTO, false)!
  assert.deepEqual(chair.ankleR, PHOTO.ankleR)
  assert.ok(chair.ankleL[1] < chair.kneeL[1] - 0.2)
  assert.equal(foldHiddenLeg({ ...PHOTO, kneeR: [-0.08, 0.55, 0.1] }, true), null)
  const raised: Joints = { ...PHOTO, kneeL: [0.2, 1.1, 0.25], ankleL: [0.2, 0.83, 0.3] }
  assert.deepEqual(foldHiddenLeg(raised, true)!.kneeL, raised.kneeL, 'two visible legs keep their own pose')
})

test('the head turns to the side of the picture that was chosen', () => {
  assert.ok(Math.abs(headTurn(PHOTO).yaw) < 10)
  for (const [look, side] of [['left', -1], ['right', 1]] as const) {
    const turned = turnHead(PHOTO, look)
    assert.ok(headTurn(turned).yaw * side > 20)
    assert.ok((turned.nose[0] - PHOTO.nose[0]) * side > 0.03)
    assert.ok(Math.abs(headTurn(turnHead(turned, look)).yaw - headTurn(turned).yaw) < 0.1, 'far enough already')
    assert.ok(Math.abs(headTurn(turnHead(turned, 'camera')).yaw) < 1)
  }
  assert.ok(headTurn(turnHead(PHOTO, 'up')).pitch > headTurn(PHOTO).pitch + 5)
  assert.ok(headTurn(turnHead(PHOTO, 'down')).pitch < headTurn(PHOTO).pitch - 5)
})

test('measured words replace guesses about head and hidden legs, and nothing else', () => {
  const guess = 'Sitting on the floor, one leg bent, the other leg extended, one hand resting on the knee, the other hand touching the ground, head tilted slightly down'
  const joints = turnHead(foldHiddenLeg(PHOTO, true)!, 'right')
  const words = poseWords(joints, true, 'en', 'right')
  assert.equal(measuredDescription(guess, words, ', '), 'Sitting on the floor, both legs closed and folded to the same side, knee touching knee, both knees low near the floor, one hand resting on the knee, the other hand touching the ground')
  assert.match(words.sides, /lower legs and feet on the left side of the picture, head turned towards the right side of the picture/)
  assert.equal(measuredDescription(guess, poseWords(PHOTO, false, 'en'), ', '), guess.replace(', head tilted slightly down', ''), 'visible legs keep their words')
  const chair = { ...joints, ankleR: [joints.kneeR[0], joints.kneeR[1] - 0.42, joints.kneeR[2]], ankleL: [joints.kneeL[0], joints.kneeL[1] - 0.42, joints.kneeL[2]] } as Joints
  assert.equal(poseWords(chair, true, 'en').legs, 'both legs closed and bent, knee beside knee', 'no floor under the knees on a chair')
  assert.equal(measuredDescription('坐在地上，一腿伸直，一只手放在膝盖上，低头', poseWords(joints, true, 'zh'), '，'), '坐在地上，双腿并拢，弯向同一侧，双膝相贴，膝盖都低低地靠近地面，一只手放在膝盖上')
})

test('the figure is drawn whole from every side, with its depth map', () => {
  const joints = foldHiddenLeg(PHOTO, true)!
  const { min, max, yaw } = measureFigure(joints)
  assert.ok(max[1] - min[1] > 0.6 && max[1] - min[1] < 1.1, 'a sitting adult')
  assert.ok(Math.abs(yaw) < 25)
  const center = min.map((v, i) => (v + max[i]) / 2) as [number, number, number]
  for (const [turn, pitch] of [[0, 0], [-90, 0], [40, 35]]) {
    const { figure, depth } = drawFigure(joints, orbit(center, turn, pitch, 4, 24), 90, 120)
    const body = Array.from({ length: 90 * 120 }, (_, i) => figure.data[i * 4 + 3] > 0)
    const share = body.filter(Boolean).length / body.length
    assert.ok(share > 0.05 && share < 0.5, String(share))
    assert.equal(body.some((on, i) => on && (i % 90 === 0 || i % 90 === 89 || i < 90 || i >= body.length - 90)), false, 'nothing is cut off')
    const near = body.flatMap((on, i) => (on ? [depth.data[i * 4]] : []))
    assert.ok(Math.max(...near) === 255 && Math.min(...near) < 80)
  }
  assert.equal(readJoints({ nose: [1, 2] }, { nose: [1, 2] }), null)
})
