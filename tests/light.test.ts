import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { fitLight } from '../src/lib/lightFit'
import { DEFAULT_LIGHT, faceBox, faceStops, isAiry, isBounced, lightDifferences, lightGuide, lightPattern, type LightReading, lightWords, mainSide, readAnswers, SOURCES } from '../src/lib/lightSetup'
import { applyEdit, type Edit, measureLook, NO_EDIT, scaleEdit, suggestEdit } from '../src/lib/photoLook'
import { lightPlan, powerText } from '../src/lib/lightPlan'
import { lightScene, measure } from '../src/lib/lightScene'
import { drawFigure, figure, lit } from '../src/lib/clayFigure'
import { brightness, hitAt, lamps, orbit, project, throughCamera } from '../src/lib/stageView'
import { lightOptions } from '../src/components/light/lightOptions'
import { lightBall } from '../src/lib/lightBall'
import { LIGHT_PRESETS, lightPresets, ownPhoto } from '../src/lib/lightPresets'
import { dimRoom, shading } from '../src/lib/relight'
import type { Pixels } from '../src/lib/roomCamera'

const SIZE = 96
const FACE = { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }
const picture = (color: (x: number, y: number) => number[], size = SIZE): Pixels => {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([...color(x, y), 255], (y * size + x) * 4)
  return { data, width: size, height: size }
}
const encode = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

/** A ball lit from one direction, and its surfaces. */
const surface = (x: number, y: number) => {
  const [a, b] = [((x + 0.5) / SIZE - 0.5) / 0.42, (0.5 - (y + 0.5) / SIZE) / 0.42]
  const rest = 1 - a * a - b * b
  return rest > 0 ? [a, b, Math.sqrt(rest)] : null
}
const normals = picture((x, y) => surface(x, y)?.map((v) => (v + 1) * 127.5) ?? [0, 0, 0])
const ball = (side: number, height: number, base = 0.05, gain = 0.5) => {
  const [a, h] = [(side * Math.PI) / 180, (height * Math.PI) / 180]
  const light = [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)]
  return picture((x, y) => { const v = encode(base + gain * Math.max(0, surface(x, y)?.reduce((sum, n, i) => sum + n * light[i], 0) ?? 0)); return [v, v, v] })
}

test('the direction of the light is calculated from the brightness of the surfaces', () => {
  for (const [side, height] of [[0, 30], [45, 30], [-60, 15], [90, 0], [-120, -30]]) {
    const found = fitLight(ball(side, height), normals, FACE)!
    assert.ok(Math.abs(found.side - side) <= 10 && Math.abs(found.height - height) <= 10, `${side}/${height} -> ${found.side}/${found.height}`)
    assert.ok(found.fit > 0.5)
  }
  assert.ok(fitLight(ball(45, 30, 0.02), normals, FACE)!.stops > fitLight(ball(45, 30, 0.3), normals, FACE)!.stops)
  assert.equal(fitLight(ball(0, 0), picture(() => [128, 128, 128]), FACE), null, 'no surfaces, no answer')
})

const ANSWER = 'SOURCE: window\nEDGES: soft\nFROM: right\nBEHIND: right\nBACKDROP: bright\nMIX: one color'

test('the answers of the model become a reading, also when they are incomplete', () => {
  const fit = { side: -118, height: -41, stops: 1.84, fit: 0.4 }
  const reading = readAnswers({ light: ANSWER, patches: 'Yes.', face: '' }, fit, 0.63)
  assert.deepEqual(reading, { source: 'window', hard: true, side: -118, height: -41, even: false, stops: 1.8, back: 'right', backdrop: 'bright', mixed: false, face: 0.6, measured: true })
  assert.equal(lightPattern(reading), 'bounced')
  assert.equal(mainSide(reading), 140, 'the window is behind the person, not where the bounced light comes from')

  const unclear = readAnswers({ light: ANSWER, patches: 'no', face: '' }, { ...fit, fit: 0.05 }, 0)
  assert.equal(unclear.side, 45, 'a face that shows nothing leaves the side to the model')
  assert.equal(unclear.measured, undefined)
  assert.equal(unclear.hard, false)

  const flash = readAnswers({ light: 'SOURCE: bare flash\nFROM: front\nBEHIND: both', patches: 'yes', face: '' }, { ...fit, fit: 0.05 }, 0)
  assert.deepEqual([flash.source, flash.even, flash.back], ['flash', true, 'none'])
  assert.equal(readAnswers({ light: 'nonsense', patches: '', face: '' }, null).source, 'window')
})

test('the face box is read from the answer and used for its brightness', () => {
  assert.deepEqual(faceBox('```json\n{"bbox_2d": [100, 200, 500, 700]}\n```'), { left: 0.1, top: 0.2, right: 0.5, bottom: 0.7 })
  for (const answer of ['none', '[1, 2, 3]', '[5, 5, 5, 5]']) assert.equal(faceBox(answer), null)
  const gray = encode(0.18)
  assert.ok(Math.abs(faceStops(picture(() => [gray, gray, gray]), FACE)) < 0.02)
  const brighter = encode(0.36)
  assert.ok(Math.abs(faceStops(picture(() => [brighter, brighter, brighter]), FACE) - 1) < 0.02)
})

const light = (change: Partial<LightReading>): LightReading => ({ ...DEFAULT_LIGHT, ...change })

test('every light has a name and complete steps for a window and for a lamp', () => {
  const names = [[0, 40], [0, 10], [30, 30], [55, 30], [90, 20], [150, 20], [0, -30]].map(([side, height]) => lightPattern(light({ side, height })))
  assert.deepEqual(names, ['butterfly', 'front', 'loop', 'rembrandt', 'split', 'behind', 'under'])
  assert.equal(lightPattern(light({ even: true })), 'even')
  assert.equal(isBounced(light({ side: 60, back: 'right' })), false, 'the same light can draw the edge')
  for (const gear of ['window', 'lamp'] as const) for (const side of [-120, 0, 60]) for (const back of ['none', 'left', 'both'] as const) for (const hard of [true, false]) {
    const steps = lightGuide(light({ side, back, hard, face: 0.5 }), gear)
    assert.ok(steps.length >= 5 && steps.every((step) => step.title && step.text.length && step.text.every((line) => line && !/\{\w+\}|undefined|NaN/.test(line))))
  }
})

test('only real differences ask for another shot', () => {
  const goal = light({ side: -60, back: 'left', backdrop: 'bright' })
  assert.deepEqual(lightDifferences(goal, goal), [])
  assert.deepEqual(lightDifferences(goal, { ...goal, side: -45, backdrop: 'middle' }), [], 'the model wavers between neighbors')
  assert.equal(lightDifferences(goal, { ...goal, side: 60 }).length, 1)
  assert.equal(lightDifferences(goal, { ...goal, back: 'none', hard: true, backdrop: 'dark' }).length, 3)
})

/** Gray steps with some color, like a room. */
const room = (change = (rgb: number[]) => rgb) => picture((x, y) => {
  const v = 40 + (x / SIZE) * 180
  return change(y < 72 ? [v, v, v] : y < 84 ? [v, v * 0.6, v * 0.4] : [v * 0.5, v * 0.6, v])
})
const difference = (a: Pixels, b: Pixels) => a.data.reduce((sum, v, i) => sum + Math.abs(v - b.data[i]), 0) / a.data.length
const EXPOSED: Edit = { ...NO_EDIT, exposure: 0.5 }

test('corrections undo a darker photo and yellow light', () => {
  const goal = room()
  const same = suggestEdit(measureLook(goal), measureLook(goal))
  assert.deepEqual(same, NO_EDIT)
  assert.deepEqual(applyEdit(goal, NO_EDIT).data, goal.data)
  for (const [name, change] of [['dark', (c: number[]) => c.map((v) => v * 0.7)], ['yellow', ([r, g, b]: number[]) => [r * 1.12, g, b * 0.75]]] as const) {
    const mine = room(change), edit = suggestEdit(measureLook(mine), measureLook(goal))
    assert.ok(difference(applyEdit(mine, edit), goal) < difference(mine, goal) * 0.45, `${name}: ${difference(mine, goal)} -> ${difference(applyEdit(mine, edit), goal)}`)
  }
})

test('a correction stays moderate and spares the face', () => {
  const dark = measureLook(room((c) => c.map((v) => v * 0.3))), goal = measureLook(room())
  const free = suggestEdit(dark, goal)
  assert.ok(free.exposure > 0.5 && free.exposure <= 1.2)
  assert.ok(suggestEdit(dark, goal, { mine: 0.6, goal: 0.6 }).exposure <= 0, 'the face is as bright as it should be')
  assert.deepEqual(scaleEdit({ ...EXPOSED, contrast: 21 }, 50), { ...NO_EDIT, exposure: 0.25, contrast: 11 })
})

test('an edit keeps the order of brightness, and color does not change it', () => {
  const ramp = picture((x) => { const v = (x / (SIZE - 1)) * 255; return [v, v, v] })
  for (const edit of [{ ...NO_EDIT, contrast: 100, highlights: -100, shadows: 100 }, { ...NO_EDIT, contrast: -100, highlights: 100, shadows: -100 }, { ...EXPOSED, exposure: 2 }]) {
    const { data } = applyEdit(ramp, edit)
    for (let x = 1; x < SIZE; x++) assert.ok(data[x * 4] >= data[(x - 1) * 4])
  }
  const mean = ({ tones }: ReturnType<typeof measureLook>) => tones.reduce((a, b) => a + b) / tones.length
  assert.ok(Math.abs(mean(measureLook(applyEdit(room(), { ...NO_EDIT, temperature: -100, tint: 40 }))) - mean(measureLook(room()))) < 0.02)
})

const BOUNCED: LightReading = { source: 'sun', hard: true, side: -40, height: -20, even: false, stops: 1, back: 'right', backdrop: 'bright', mixed: false }

test('a soft light in a bright place asks for a bright picture with full colors and one more lamp', () => {
  const bright = lightPresets().find(({ id }) => id === 'preset-bright')!.reading
  for (const place of [true, false]) {
    assert.match(lightWords(bright, 'en', place), /^bright and airy picture.*full saturated colors/)
    // Named, they were painted white, or burned out.
    assert.doesNotMatch(lightWords(bright, 'en', place), /white|high-key/)
  }
  assert.deepEqual(LIGHT_PRESETS.filter((id) => isAiry(lightPresets().find((preset) => preset.id === `preset-${id}`)!.reading)), ['bright'])
  assert.notEqual(lightPlan(bright)[1].kind, lightPlan({ ...bright, stops: 2 })[1].kind)
})

test('a light becomes words that name the sides of the picture and no lamp or window', () => {
  assert.equal(
    lightWords({ ...DEFAULT_LIGHT, source: 'softbox', side: 60, height: 45, stops: 4, back: 'left', backdrop: 'dark' }, 'en'),
    'soft studio light from the front right of the picture, high above the head. Shadows are soft and fade slowly. The left side of the face and body falls into deep shadow. Light from behind makes a bright edge on the hair and shoulder on the left. The background is darker than the person',
  )
  const bounced = lightWords(BOUNCED, 'en')
  assert.match(bounced, /^strong hard sunlight from behind the person on the right\. .*hair, shoulder and arm on the right.*reflected from the left.*crisp edges.*brighter/)
  assert.match(lightWords({ ...DEFAULT_LIGHT, source: 'flash', hard: true, even: true, side: 0 }, 'en'), /from the camera\. The face is lit evenly, almost without shadows$/)
  assert.match(lightWords({ ...DEFAULT_LIGHT, side: 180 }, 'en'), /from directly behind/)
  for (const source of SOURCES) {
    assert.doesNotMatch(lightWords({ ...DEFAULT_LIGHT, source }, 'en'), /window|softbox|\blamp|\bring\b|[\u4e00-\u9fff]/)
    assert.doesNotMatch(lightWords({ ...DEFAULT_LIGHT, source }, 'zh'), /[a-z]/i)
  }
})

test('every ready-made light has words of its own and a picture to measure', () => {
  const presets = lightPresets()
  assert.equal(presets.length, LIGHT_PRESETS.length)
  for (const { url, name, effect } of presets) assert.ok(name && effect && existsSync(new URL(`..${url}`, import.meta.url)) && !ownPhoto({ url }), url)
  assert.equal(new Set(presets.map(({ reading }) => lightWords(reading, 'en', true))).size, presets.length)
  assert.equal(lightPattern(presets.find(({ id }) => id === 'preset-sun')!.reading), 'bounced')
  assert.equal(lightPattern(presets.find(({ id }) => id === 'preset-rembrandt')!.reading), 'rembrandt')
})

test('a person in a room is lit from the side of the setup, and a dark setup dims the room', () => {
  const room = picture(() => [200, 190, 180])
  const gray = (lit: Pixels, x: number, y = 0.5) => lit.data[(Math.round(y * SIZE) * SIZE + Math.round(x * SIZE)) * 4]
  const reading = (light: Partial<LightReading>) => ({ ...DEFAULT_LIGHT, height: 0, ...light })
  const setup = (light: Partial<LightReading>) => shading(normals, reading(light))
  const [right, left] = [setup({ side: 70, stops: 3 }), setup({ side: -70, stops: 3 })]
  assert.ok(gray(right, 0.8) > gray(right, 0.2) + 60 && gray(left, 0.2) > gray(left, 0.8) + 60)
  assert.ok(gray(right, 0.02, 0.02) > gray(right, 0.2) && gray(right, 0.02, 0.02) < gray(right, 0.8), 'hair beside the body gets the middle')
  assert.equal(gray(dimRoom(room, reading({ side: 70 })), 0.02, 0.02), 200, 'the room keeps its light')
  const dark = dimRoom(room, reading({ side: 70, backdrop: 'dark' }))
  assert.ok(gray(dark, 0.02, 0.02) < 110 && gray(dark, 0.02, 0.02) > 20, 'dim, but not lost')
  assert.ok(gray(setup({ side: 0, back: 'right' }), 0.91) > gray(setup({ side: 0 }), 0.91) + 40, 'a rim light shows at the edge')
})

test('the plan of a light names every lamp, the reflector and the camera', () => {
  const rows = (id: string) => Object.fromEntries(lightPlan(lightPresets().find((preset) => preset.id === `preset-${id}`)!.reading).map((row) => [row.id, row]))
  for (const { id } of lightPresets()) for (const row of ['main', 'background', 'camera']) assert.ok(rows(id.slice(7))[row], `${id} ${row}`)
  assert.match(rows('side').main.where, /右侧，90°/)
  assert.match(rows('side').fill.where, /左侧，90°/)
  assert.match(rows('rim').rim.where, /左右各一盏/)
  assert.match(rows('sun').main.where, /身后右侧，140°/)
  assert.match(rows('sun').fill.where, /左侧，40°/)
  assert.equal(rows('even').fill, undefined)
  assert.equal(powerText(-2), '比主光暗 2 档（约 1/4）')
  assert.equal(powerText(0.1), '与主光相同')
})

test('the gray ball shows from where the light comes and differs between all ready-made lights', () => {
  const at = ({ data, width }: Pixels, u: number, v: number) => data[(Math.floor(v * width) * width + Math.floor(u * width)) * 4]
  const show = (light: Partial<LightReading>) => lightBall({ ...DEFAULT_LIGHT, ...light }, 80)
  const [left, right] = [show({ side: -90, hard: true, stops: 4 }), show({ side: 90, hard: true, stops: 4 })]
  assert.ok(at(left, 0.25, 0.5) > at(left, 0.75, 0.5) + 60)
  assert.ok(at(right, 0.75, 0.5) > at(right, 0.25, 0.5) + 60)
  const above = show({ side: 0, height: 60 })
  assert.ok(at(above, 0.5, 0.3) > at(above, 0.5, 0.78) + 30)
  // Bright on both edges, dark in the middle.
  const rim = lightBall(lightPresets().find(({ id }) => id === 'preset-rim')!.reading, 80)
  assert.ok(Math.min(at(rim, 0.25, 0.3), at(rim, 0.75, 0.3)) > at(rim, 0.5, 0.5) + 20)
  assert.equal(new Set(lightPresets().map(({ reading }) => lightBall(reading, 40).data.join())).size, LIGHT_PRESETS.length)
})

test('lights for the burst: ready-made, own, and one whose setup was deleted', () => {
  const own = { id: 'a', name: '', url: 'data:a', reading: DEFAULT_LIGHT }
  const list = lightOptions([own, { id: 'b', name: 'not read yet', url: 'data:b' }], { id: 'gone', name: 'Old', reading: DEFAULT_LIGHT })
  assert.deepEqual(list.map(({ id }) => id), [...LIGHT_PRESETS.map((id) => `preset-${id}`), 'a', 'gone'])
  assert.ok(list.every(({ name, effect }) => name && effect))
  assert.equal(list.at(-1)!.url, undefined)
  assert.equal(lightOptions([own], { id: 'a', name: '', reading: DEFAULT_LIGHT }).length, LIGHT_PRESETS.length + 1)
})

const preset = (id: string) => lightPresets().find((item) => item.id === `preset-${id}`)!.reading
const placed = (id: string, gear: 'window' | 'lamp' = 'lamp') => Object.fromEntries(lightScene(preset(id), gear).items.map((item) => [item.id, { ...item, ...measure(item) }]))

test('the 3D set puts every lamp where the written settings say', () => {
  const { main, fill, camera } = placed('rembrandt')
  assert.deepEqual([main.side, main.tilt, main.away, main.height], [55, 40, 1.5, 2.9])
  assert.ok(main.at[0] > 0 && main.at[2] > 0, 'right of the picture and on the side of the camera')
  assert.equal(fill.kind, 'flag', 'deep shadow needs black, not a reflector')
  assert.deepEqual([camera.side, camera.away], [0, 2])
  assert.equal(lightPlan(preset('rembrandt'))[0].height, '比眼睛高约 130 厘米，向下倾斜')

  assert.equal(placed('beauty').main.boom, true, 'a stand in front of the camera would be in the picture')
  assert.deepEqual(['main-left', 'main-right'].map((id) => placed('even')[id].side), [-45, 45])
  assert.deepEqual(['rim-left', 'rim-right'].map((id) => placed('rim')[id].side), [-145, 145])
  assert.equal(placed('flash').main.kind, 'flash')
  assert.deepEqual([placed('sun', 'window').main.kind, placed('sun').main.kind, placed('window', 'window').main.kind], ['sun', 'head', 'window'])
  assert.ok(placed('sun').fill.tilt < 0, 'the board shines up at the face')
  for (const { reading } of lightPresets()) for (const gear of ['window', 'lamp'] as const) {
    const { items, wall } = lightScene(reading, gear)
    for (const { at, id } of items) assert.ok(-at[2] < wall && at[1] > 0, `${id} is in front of the wall`)
  }
  const full = lightScene(preset('window'), 'lamp', 'full').items.find(({ id }) => id === 'camera')!
  assert.deepEqual([measure(full).away, measure(full).height], [4, 1])
})

test('the 3D set is in the picture from every side and shows left and right as the photo does', () => {
  for (const { reading } of lightPresets()) for (const turn of [0, 70, 180, 250]) for (const tilt of [3, 20, 90]) {
    const stage = lightScene(reading, 'lamp'), eye = orbit(stage, { turn, tilt, zoom: 1 }, 600, 450)
    for (const { at, id } of stage.items) {
      const spot = project(eye, at)
      assert.ok(spot && spot.x > 0 && spot.x < 600 && spot.y > 0 && spot.y < 450, `${id} at ${turn}/${tilt}`)
    }
  }
  const stage = lightScene(preset('rembrandt'), 'lamp')
  const at = (eye: ReturnType<typeof orbit>, point: [number, number, number]) => project(eye, point)!
  const above = orbit(stage, { turn: 0, tilt: 90, zoom: 1 }, 600, 450), photo = throughCamera(stage, 600, 450)
  assert.ok(at(above, [1, 1, 0]).x > at(above, [-1, 1, 0]).x && at(above, [0, 1, 1]).y > at(above, [0, 1, -1]).y, 'the camera is at the bottom')
  assert.ok(at(photo, [0.3, 1.5, 0]).x > 300 && at(photo, [0, 1.7, 0]).y < at(photo, [0, 1, 0]).y)

  const lit = lamps(stage, 3.5)
  assert.ok(brightness([0, 1.6, 0], [1, 0, 0], lit) > 3 * brightness([0, 1.6, 0], [-1, 0, 0], lit), 'the right side of the face is bright')
  const hits = [{ id: 'back', points: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { id: 'front', points: [[5, 5], [15, 5], [15, 15], [5, 15]] }].map(({ id, points }) => ({ id, points: points.map(([x, y]) => ({ x, y, far: 1 })) }))
  assert.deepEqual([hitAt(hits, 7, 7), hitAt(hits, 2, 2), hitAt(hits, 20, 20), hitAt(hits, 20, 15, 10)], ['front', 'back', undefined, 'front'])
})

test('the clay person is 1.70 m tall, stands on the floor and is brighter on the side of the lamp', () => {
  const { points } = figure(), heights = Array.from(points).filter((_, i) => i % 3 === 1)
  const [low, high] = [heights.reduce((a, b) => Math.min(a, b)), heights.reduce((a, b) => Math.max(a, b))]
  assert.ok(Math.abs(high - 1.7) < 0.01 && Math.abs(low) < 0.01, `${low} to ${high}`)
  const lamp = [{ at: [1.5, 1.8, 0.8] as [number, number, number], power: 1, soft: true }], light = lit(lamp)
  const mean = (side: number) => { const list = Array.from(light).filter((_, n) => points[n * 3] * side > 0.05 && points[n * 3 + 1] > 1.5); return list.reduce((a, b) => a + b, 0) / list.length }
  assert.ok(mean(1) > mean(-1) * 2)
  const drawn = drawFigure(throughCamera(lightScene(preset('rembrandt'), 'lamp', 'full'), 300, 225), lamp, 1)!
  assert.ok(drawn.height > 120 && drawn.pixels.some(Boolean))
})
