// Runs the 3D body workflow on ComfyUI: a picture goes in, the same body from any camera comes out.
import {
  add, type BodyCamera, type BodyReading, type BodyRender, BODY_LOADER, bodyWorkflow, type Dots, dot, DOT_COLORS, leanOnFloor, orbit, photoTilt, type PixelBox, PROBE, PROBE_CAMERAS, readBody, seenAt, type Vec3,
} from '@/lib/bodyCamera'
import { cleanDescription, DESCRIBE_LOADER, DESCRIBE_NODE, type DescribeKind, type DescribeLanguage, describeWorkflow, lookWorkflow, posePhotoWorkflow } from '@/lib/describe'
import { blobToDataUrl, comfyFetch, uploadImageToComfy } from '@/services/aiGenerator'
import { canWakeComfy, COMFY_SEEN_KEY, wakeComfy } from '@/services/comfyWake'
import { FLUX2_KLEIN_SINGLE_IMAGE, loadImage } from '@/services/aiShared'
import type { Cut, HeadSpot } from '@/lib/framing'
import { pastePlace, personCut, PLATE } from '@/lib/roomShot'
import { type PosePicture, shotCuts } from '@/lib/poseImage'
import { type BodyEnds, bodyEnds, drawFigure, foldHiddenLeg, JOINT_COLORS, type Joints, measureFigure, readJoints, turnHead } from '@/lib/bodyFigure'
import type { PosePhoto } from '@/lib/photoshoot'
import type { Angle } from '@/lib/poseAngles'
import { feetWords, headHidden, leanOf, type Rest, restOf } from '@/lib/bodyLevel'
import { bodyView, endWords, HEAD_HIDDEN, isTurned } from '@/lib/poseView'
import { poseImagePath } from '@/lib/recipeImages'
import { bodyPicture } from '@/lib/poseWords'
import { bestSpot, measureRoom, placeBody, readGlb, ROOM_LOADER, type RoomMesh, roomWorkflow, type RoomSpace, seenFrom } from '@/lib/room'
import { dimRoom, shading } from '@/lib/relight'
import { outlineBody, silhouette } from '@/lib/bodyLines'
import { FILL_PROMPT, fillGaps, isSteep, knownPixels, type Pixels, redrawRoom, steepCamera } from '@/lib/roomCamera'
import { fitLight } from '@/lib/lightFit'
import { faceBox, faceStops, type LightReading, lightWorkflow, readAnswers, surfaceWorkflow } from '@/lib/lightSetup'
import type { ApiConfig, PoseItem } from '@/types/gallery'

const WAIT_MS = 5 * 60_000

/** Whether this ComfyUI has a node, together with its model file when one is given. Asked once per page visit when the answer is yes. */
const found = new Set<string>()
/** What was found on earlier visits. A sleeping ComfyUI that can be woken still has it. */
const seenBefore = (): string[] => { try { return JSON.parse(localStorage.getItem(COMFY_SEEN_KEY) ?? '[]') } catch { return [] } }
export async function hasComfyModel(config: ApiConfig, { node, input, file }: { node: string; input?: string; file?: string }): Promise<boolean> {
  if (config.activeProvider !== 'comfyui') return false
  const { baseUrl, apiKey } = config.providers.comfyui
  const key = `${baseUrl}|${node}|${file}`
  if (found.has(key)) return true
  try {
    const res = await comfyFetch(baseUrl, `/object_info/${node}`, {}, apiKey, 8000)
    const inputs = res.ok ? (await res.json())?.[node]?.input : undefined
    const spec = input ? inputs?.required?.[input] : undefined
    const files: string[] = Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options ?? []
    if (file ? files.some((name) => name.split(/[\\/]/).pop() === file) : inputs) {
      found.add(key)
      try { localStorage.setItem(COMFY_SEEN_KEY, JSON.stringify([...new Set([...seenBefore(), key])])) } catch { /* Only a shortcut. */ }
    }
  } catch {
    // An offline ComfyUI is reported by the next request that needs it.
    if (seenBefore().includes(key)) return canWakeComfy(baseUrl)
  }
  return found.has(key)
}
export const canReadBodies = (config: ApiConfig) => hasComfyModel(config, BODY_LOADER)

/** Runs a workflow outside the image queue and returns what each named node saved. */
export async function runComfyWorkflow(config: ApiConfig, workflow: Record<string, unknown>): Promise<Record<string, any>> {
  const { baseUrl, apiKey } = config.providers.comfyui
  await wakeComfy(baseUrl)
  const res = await comfyFetch(baseUrl, '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: workflow }) }, apiKey, 60_000)
  const answer = await res.json().catch(() => null)
  if (!res.ok || !answer?.prompt_id) throw new Error(`[ComfyUI] ${answer?.error?.message ?? `HTTP ${res.status}`}`)
  const until = Date.now() + WAIT_MS
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const history = await comfyFetch(baseUrl, `/history/${answer.prompt_id}`, {}, apiKey, 15_000).then((item) => item.json()).catch(() => {
      // The computer may have fallen asleep in the middle of the work.
      void wakeComfy(baseUrl).catch(() => {})
      return null
    })
    const item = history?.[answer.prompt_id]
    if (!item) continue
    if (item.status?.status_str === 'error') throw new Error(`[ComfyUI] ${item.status.messages?.find(([kind]: [string]) => kind === 'execution_error')?.[1]?.exception_message ?? 'error'}`)
    if (item.status?.completed !== false) return item.outputs ?? {}
  }
  throw new Error('[ComfyUI] timeout')
}

export async function comfyFile(config: ApiConfig, file: { filename: string; subfolder?: string; type?: string }): Promise<Blob> {
  const { baseUrl, apiKey } = config.providers.comfyui
  const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? '', type: file.type ?? 'output' })
  const res = await comfyFetch(baseUrl, `/view?${query}`, {}, apiKey, 60_000)
  if (!res.ok) throw new Error(`[ComfyUI] HTTP ${res.status}`)
  return res.blob()
}

export async function uploadToComfy(config: ApiConfig, src: string, prefix: string) {
  const { baseUrl, apiKey } = config.providers.comfyui
  await wakeComfy(baseUrl)
  return uploadImageToComfy(baseUrl, src, prefix, apiKey)
}

// --- Descriptions ----------------------------------------------------------------------------------------------

export const canDescribe = async (config: ApiConfig) => (await hasComfyModel(config, DESCRIBE_LOADER)) && hasComfyModel(config, { node: DESCRIBE_NODE })

/** What a pose, outfit or scene picture shows, as one line for its description field. */
export async function describePicture(config: ApiConfig, url: string, kind: DescribeKind, language: DescribeLanguage): Promise<string> {
  const image = await uploadToComfy(config, url, 'studio_words')
  const outputs = await runComfyWorkflow(config, describeWorkflow(image, kind, language))
  const words = cleanDescription(String(outputs.words?.text?.[0] ?? ''), kind, language === 'zh' ? '，' : ', ')
  if (!words) throw new Error('[ComfyUI] no text')
  return words
}

/** How a photo is lit. Without MoGe the direction is only a guess of the model. */
export async function readLight(config: ApiConfig, url: string): Promise<LightReading> {
  const image = await uploadToComfy(config, url, 'studio_light')
  const outputs = await runComfyWorkflow(config, lightWorkflow(image))
  const answer = (name: string) => String(outputs[name]?.text?.[0] ?? '')
  const answers = { light: answer('light'), patches: answer('patches'), face: answer('face') }
  if (!/SOURCE/i.test(answers.light)) throw new Error('[ComfyUI] no text')
  const box = faceBox(answers.face)
  if (!box) return readAnswers(answers, null)
  if (!(await hasComfyModel(config, ROOM_LOADER))) return readAnswers(answers, null, faceStops(await pixels(url, 900), box))
  const file = (await runComfyWorkflow(config, surfaceWorkflow(image, ROOM_LOADER))).surfaces?.images?.[0]
  if (!file) throw new Error('[ComfyUI] no image')
  const normals = await pixels(await blobToDataUrl(await comfyFile(config, file)))
  // Both pictures need the same size, pixel on pixel.
  const canvas = document.createElement('canvas')
  canvas.width = normals.width
  canvas.height = normals.height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(await loadImage(url), 0, 0, canvas.width, canvas.height)
  const photo = context.getImageData(0, 0, canvas.width, canvas.height)
  return readAnswers(answers, fitLight(photo, normals, box), faceStops(photo, box))
}

/** Whether the photo ends above the feet, and whether the person looks somewhere else than into the camera. */
export async function checkPosePhoto(config: ApiConfig, url: string): Promise<{ cut: boolean; away: boolean }> {
  const first = await runComfyWorkflow(config, posePhotoWorkflow(await uploadToComfy(config, url, 'studio_words')))
  const cut = /^\W*outside/i.test(String(first.feet?.text?.[0] ?? ''))
  const box = faceBox(String(first.face?.text?.[0] ?? ''))
  if (!box) return { cut, away: false }
  const image = await loadImage(url)
  const canvas = document.createElement('canvas')
  const [w, h] = [(box.right - box.left) * image.width, (box.bottom - box.top) * image.height]
  canvas.width = 700
  canvas.height = Math.round((700 * h) / w)
  // Half a face more in each direction, so the model sees a head.
  canvas.getContext('2d')!.drawImage(image, box.left * image.width - w / 4, box.top * image.height - h / 4, w * 1.5, h * 1.5, 0, 0, canvas.width, canvas.height)
  const { look } = await runComfyWorkflow(config, lookWorkflow(await uploadToComfy(config, canvas.toDataURL('image/jpeg', 0.92), 'studio_face')))
  return { cut, away: /^\W*no/i.test(String(look?.text?.[0] ?? '')) }
}

// --- Bodies ----------------------------------------------------------------------------------------------------

async function renderAll(config: ApiConfig, image: string, tilt: number, renders: Record<string, BodyRender>): Promise<Record<string, string>> {
  const outputs = await runComfyWorkflow(config, bodyWorkflow(image, tilt, renders))
  return Object.fromEntries(await Promise.all(Object.keys(renders).map(async (name) => {
    const file = outputs[name]?.images?.[0]
    if (!file) throw new Error('[ComfyUI] no image')
    return [name, await blobToDataUrl(await comfyFile(config, file))] as const
  })))
}

export async function pixels(url: string, maxSide = Infinity): Promise<ImageData> {
  const image = await loadImage(url)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

export function findDots<Name extends string = keyof Dots>({ data, width }: Pick<ImageData, 'data' | 'width'>, colors: Record<Name, readonly number[]> = DOT_COLORS as never): Partial<Record<Name, [number, number]>> {
  const sums = (Object.entries(colors) as [Name, readonly number[]][]).map(([name, color]) => ({ name, color, x: 0, y: 0, n: 0 }))
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] + data[i + 1] + data[i + 2] < 200) continue
    for (const sum of sums) {
      if (Math.abs(data[i] - sum.color[0]) > 12 || Math.abs(data[i + 1] - sum.color[1]) > 12 || Math.abs(data[i + 2] - sum.color[2]) > 12) continue
      sum.x += (i / 4) % width; sum.y += Math.floor(i / 4 / width); sum.n++
    }
  }
  return Object.fromEntries(sums.filter((sum) => sum.n > 0).map((sum) => [sum.name, [sum.x / sum.n, sum.y / sum.n]])) as Partial<Record<Name, [number, number]>>
}

/** The body is gray on pure white. */
export function bodyBox({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): PixelBox | null {
  const box = { left: width, top: height, right: -1, bottom: -1 }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 235) continue
    const x = (i / 4) % width, y = Math.floor(i / 4 / width)
    box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y)
  }
  return box.right < 0 ? null : box
}

/** The lowest pixel of every column, and the column of the center of mass. */
function underside({ data, width, height }: ImageData): { outline: number[]; middle: number } {
  const outline = Array<number>(width).fill(-1)
  let sum = 0, count = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4] > 235) continue
    outline[x] = y; sum += x; count++
  }
  return { outline, middle: count ? sum / count : 0 }
}

export interface ReadBody {
  /** The uploaded picture; empty for a figure. */
  image: string
  body: BodyReading
  joints: Joints | null
  ends: BodyEnds
  /** Drawn here from its joints instead of by ComfyUI. */
  figure?: Joints
}
const middleOf = (a: Vec3, b: Vec3) => a.map((value, i) => (value + b[i]) / 2) as Vec3
export const figureBody = (figure: Joints): ReadBody => ({ image: '', body: measureFigure(figure), joints: figure, figure, ends: { head: middleOf(figure.earR, figure.earL), hips: middleOf(figure.hipR, figure.hipL), knees: [figure.kneeR, figure.kneeL], feet: [figure.ankleR, figure.ankleL] } })

const findJoints = (picture: ImageData) => findDots(picture, JOINT_COLORS)

/** Uploads a picture of one person and measures the body in it. `rest` says how the body has to be in balance. */
export async function readBodyFrom(config: ApiConfig, picture: string, guess: number, rest?: Rest): Promise<ReadBody> {
  const image = await uploadToComfy(config, picture, 'studio_body')
  const size = { width: PROBE.width, height: PROBE.height }
  const probe = (level: number) => renderAll(config, image, level, {
    frontDots: { camera: PROBE_CAMERAS.front, style: 'dots', ...size }, sideDots: { camera: PROBE_CAMERAS.side, style: 'dots', ...size },
    front: { camera: PROBE_CAMERAS.front, ...size }, side: { camera: PROBE_CAMERAS.side, ...size },
  })
  let tilt = guess
  let views = await probe(tilt)
  const { outline, middle } = underside(await pixels(views.side))
  const dots = ({ frontDots, sideDots }: Record<string, string>) => Promise.all([pixels(frontDots), pixels(sideDots)])
  const jointsIn = (pictures: ImageData[]) => pictures.map(findJoints) as [ReturnType<typeof findJoints>, ReturnType<typeof findJoints>]
  const known = rest && readJoints(...jointsIn(await dots(views)))
  // A raised foot looks like a second support, so a standing body is not laid on its lowest points.
  const lean = (known && leanOf(known, rest)) || (rest === 'standing' && known ? 0 : leanOnFloor(outline, middle))
  if (Math.abs(lean) > 2) {
    tilt += lean
    // ComfyUI still has the body, so looking at it again takes less than a second.
    views = await probe(tilt)
  }
  const [[frontDots, sideDots], front, side] = await Promise.all([dots(views), pixels(views.front), pixels(views.side)])
  const [a, b] = [bodyBox(front), bodyBox(side)]
  if (!a || !b) throw new Error('No body found')
  const body = readBody(tilt, { front: findDots(frontDots), side: findDots(sideDots) }, { front: a, side: b })
  const joints = jointsIn([frontDots, sideDots])
  return { image, body, joints: readJoints(...joints), ends: bodyEnds(...joints, body) }
}

/** Words that say what a person sits on when it is not the floor. */
const SEATS = /chair|sofa|couch|bench|stool|bed\b|box|step|椅|凳|沙发|床|箱|台阶/i

/**
 * The body of an uploaded photo. When a sitting person is cut off above the feet, the leg outside the photo is put next to
 * the visible one, and a chosen direction of the eyes turns the head. Both make it a figure that is drawn here.
 * Null when the legs stay a guess.
 */
export async function readPhotoBody(config: ApiConfig, { url, cut, look, hint = '' }: PosePhoto, guess: number) {
  const read = await readBodyFrom(config, url, guess)
  const asIs = { ...read, folded: false, seen: read.body.tilt }
  const folded = Boolean(cut) && /\bsit|seated|坐/i.test(hint)
  if (!folded && !look) return asIs
  if (!read.joints) return folded ? null : asIs
  const legs = folded ? foldHiddenLeg(read.joints, !SEATS.test(hint)) : read.joints
  if (!legs) return null
  const joints = look ? turnHead(legs, look) : legs
  if (joints === read.joints) return asIs
  // An invented leg says nothing about the camera of the photo.
  return { ...figureBody(joints), folded, seen: folded ? guess : read.body.tilt }
}

const VIEW = { width: 960, height: 1280 }
/** Like the library: 3:4, white, the figure fills most of it. */
const CARD = { width: 900, height: 1200, fill: 0.9 }

/** Cuts the same part out of both pictures. */
async function toCards(mesh: string, depth: string): Promise<{ url: string; depth: string }> {
  const box = bodyBox(await pixels(mesh))
  if (!box) throw new Error('No body found')
  const [url, map] = await Promise.all([toCard(mesh, box, '#fff'), toCard(depth, box, '#000')])
  return { url, depth: map }
}

async function toCard(url: string, box: PixelBox, paper: string): Promise<string> {
  const image = await loadImage(url)
  const w = box.right - box.left + 1, h = box.bottom - box.top + 1
  const scale = Math.min((CARD.width * CARD.fill) / w, (CARD.height * CARD.fill) / h)
  const canvas = document.createElement('canvas')
  canvas.width = CARD.width
  canvas.height = CARD.height
  const context = canvas.getContext('2d')!
  context.fillStyle = paper
  context.fillRect(0, 0, CARD.width, CARD.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, box.left, box.top, w, h, (CARD.width - w * scale) / 2, (CARD.height - h * scale) / 2, w * scale, h * scale)
  return canvas.toDataURL('image/png')
}

/** All pictures of one body: by ComfyUI, or drawn here for a figure. Half the size is enough for a figure without details. */
async function renderBody(config: ApiConfig, { image, body, figure }: Pick<ReadBody, 'image' | 'body' | 'figure'>, renders: Record<string, BodyRender>): Promise<Record<string, string>> {
  if (!figure) return renderAll(config, image, body.tilt, renders)
  return Object.fromEntries(await Promise.all(Object.entries(renders).map(async ([name, { camera, width, height, style }]) => {
    const drawn = drawFigure(figure, camera, Math.round(width / 2), Math.round(height / 2))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')!
    context.fillStyle = style ? '#000' : '#fff'
    context.fillRect(0, 0, width, height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(await loadImage(toUrl(style === 'depth' ? drawn.depth : style === 'normals' ? drawn.normals : drawn.figure)), 0, 0, width, height)
    return [name, canvas.toDataURL('image/png')]
  })))
}

/** Pose pictures and depth maps of the body from the given cameras. */
export async function bodyCards(config: ApiConfig, read: Pick<ReadBody, 'image' | 'body' | 'figure'>, cameras: BodyRender['camera'][]): Promise<{ url: string; depth: string }[]> {
  const views = await renderBody(config, read, Object.fromEntries(cameras.flatMap((camera, i) => [[`view${i}`, { camera, ...VIEW }], [`depth${i}`, { camera, style: 'depth' as const, ...VIEW }]])))
  return Promise.all(cameras.map((_, i) => toCards(views[`view${i}`], views[`depth${i}`])))
}

// --- Rooms -----------------------------------------------------------------------------------------------------

/** Real sizes need both: the space of the scene and the body of the pose. */
export const canMeasureRooms = async (config: ApiConfig) => (await canReadBodies(config)) && hasComfyModel(config, ROOM_LOADER)

export async function readScene(config: ApiConfig, image: string): Promise<RoomMesh> {
  const outputs = await runComfyWorkflow(config, roomWorkflow(image))
  const file = outputs.room?.['3d']?.[0]
  if (!file) throw new Error('[ComfyUI] no geometry')
  return readGlb(await (await comfyFile(config, file)).arrayBuffer())
}

export async function measureScene(config: ApiConfig, url: string): Promise<RoomSpace> {
  const [image, { width, height }] = await Promise.all([uploadToComfy(config, url, 'studio_scene'), loadImage(url)])
  const space = measureRoom((await readScene(config, image)).positions, width, height)
  if (!space) throw new Error('No floor found')
  return space
}

/** Kept until the page is reloaded; every shot of a burst and every retake can use them again. */
const bodies = new Map<string, Promise<ReadBody>>()
const placed = new Map<string, Promise<PosePicture>>()
const uploads = new Map<string, Promise<string>>()
const views = new Map<string, Promise<string>>()
const meshes = new Map<string, Promise<RoomMesh>>()
let preparing: Promise<unknown> = Promise.resolve(), round = 0

export function remember<T>(map: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  const known = map.get(key)
  if (known) return known
  const made = make()
  map.set(key, made)
  // A failure is not remembered, so a retry really tries again.
  made.catch(() => map.delete(key))
  return made
}

const CARD_HEIGHT = 1200
type PlacedIn = NonNullable<PoseItem['room']>

const server = (config: ApiConfig) => config.providers.comfyui.baseUrl
const roomKey = (config: ApiConfig, { id, url }: PlacedIn) => `${server(config)}|${id}|${url.length}`

function bodyOf(config: ApiConfig, pose: PoseItem, asDrawn = false) {
  // A finished picture shows less than the figure it was made from: feet that point at the camera lose their depth.
  const drawn = poseImagePath(pose, false)
  const picture = asDrawn ? drawn : bodyPicture(drawn)
  return remember(bodies, `${server(config)}|${picture}`, async () => (pose.figure ? figureBody(pose.figure) : readBodyFrom(config, picture, photoTilt(pose.角度 as Angle), restOf(pose))))
}
const sceneUpload = (config: ApiConfig, room: PlacedIn) => remember(uploads, roomKey(config, room), () => uploadToComfy(config, room.url, 'studio_scene'))
const spotOf = ({ space, spot }: PlacedIn, { min, max }: BodyReading) => spot ?? bestSpot(space, max[1] - min[1], (max[2] - min[2]) / 2)

export function toUrl({ data, width, height }: Pixels): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = canvas.getContext('2d')!.createImageData(width, height)
  image.data.set(data)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

/** The scene from another camera, uploaded: drawn from the measured surfaces, and completed by FLUX.2. */
function steepScene(config: ApiConfig, room: PlacedIn, camera: BodyCamera): Promise<string> {
  const key = roomKey(config, room)
  return remember(views, `${key}|${[...camera.eye, camera.fov].map((value) => value.toFixed(2))}`, async () => {
    const mesh = await remember(meshes, key, async () => readScene(config, await sceneUpload(config, room)))
    const seen = redrawRoom(mesh, await pixels(room.url), room.space, camera, CARD.width, CARD.height)
    const image = await uploadToComfy(config, toUrl(fillGaps(seen, knownPixels(seen, 3))), 'studio_view')
    const { workflow, defaults } = structuredClone(FLUX2_KLEIN_SINGLE_IMAGE)
    workflow[defaults.poseNodeId].inputs.image = image
    workflow[defaults.promptNodeId].inputs.text = FILL_PROMPT
    const outputs = await runComfyWorkflow(config, workflow)
    const file = Object.values(outputs).flatMap((output) => output?.images ?? [])[0]
    if (!file) throw new Error('[ComfyUI] no image')
    return uploadToComfy(config, await blobToDataUrl(await comfyFile(config, file)), 'studio_view')
  })
}

/** Not seen from where the picture of the room was taken. */
const hasOwnView = (pose: PoseItem) => isSteep(pose.角度) || isTurned(pose)

function steepView(config: ApiConfig, pose: PoseItem, body: BodyReading) {
  if (!hasOwnView(pose)) return null
  const camera = steepCamera(pose.room!.space, pose.角度, spotOf(pose.room!, body), body, isTurned(pose) ? pose.view : undefined)
  return { camera, scene: () => steepScene(config, pose.room!, camera) }
}

/** With hair, in meters. */
const HEAD_SIZE = 0.24

function headIn({ ends }: ReadBody, camera: BodyCamera, width: number, height: number): HeadSpot {
  const spot = (point: Vec3) => { const { x, y, meter } = seenAt(camera, point, width, height); return { x, y, size: meter * HEAD_SIZE } }
  return { ...spot(ends.head), hips: spot(ends.hips), knees: ends.knees.map(spot), feet: ends.feet.map(spot) }
}

/** Joints for a live picture of the pose, and the size that its cameras need. */
export const poseFigure = async (config: ApiConfig, pose: PoseItem): Promise<Pick<ReadBody, 'joints' | 'body'>> => bodyOf(config, pose)

interface TurnedPicture { url: string; depth: string; words: string }
const turned = new Map<string, Promise<TurnedPicture>>()
/** The pose picture and its depth map from the chosen view. */
export async function turnedPose(config: ApiConfig, pose: PoseItem): Promise<TurnedPicture> {
  if (!isTurned(pose)) throw new Error('No view')
  const { view } = pose
  return remember(turned, `${server(config)}|${poseImagePath(pose, false)}|${view.turn}|${view.rise}`, async () => {
    const read = await bodyOf(config, pose)
    const camera = bodyView(read.body, view)
    return { ...(await bodyCards(config, read, [camera]))[0], words: endsInView(pose, read, camera) }
  })
}

/** Where the head is in a pose picture that is no line drawing. The 3D body is seen like in the picture and laid over it. */
export async function headOfPose(config: ApiConfig, pose: PoseItem, width: number, height: number, shown = poseImagePath(pose, false)): Promise<HeadSpot | null> {
  if (!(await canReadBodies(config))) return null
  const read = await bodyOf(config, pose, !isTurned(pose))
  const { min, max } = read.body
  const size = Math.hypot(...max.map((value, i) => value - min[i]))
  const camera = isTurned(pose) ? bodyView(read.body, pose.view) : orbit(middleOf(min, max), 0, read.body.tilt, 4, Math.min(90, size * 18))
  const view = { width: 480, height: 640 }
  const [body, picture] = await Promise.all([
    renderBody(config, read, { view: { camera, ...view } }).then((images) => pixels(images.view)),
    pixels(shown, 640),
  ])
  const [from, to] = [bodyBox(body), bodyBox(picture)]
  if (!from || !to) return null
  const zoom = ((to.bottom - to.top) / (from.bottom - from.top)) * (height / picture.height)
  const over = ({ x, y, size }: { x: number; y: number; size?: number }) => ({ size: (size ?? 0) * zoom, x: (to.left * width) / picture.width + (x - from.left) * zoom, y: (to.top * height) / picture.height + (y - from.top) * zoom })
  const head = headIn(read, camera, view.width, view.height)
  return { ...over(head), hips: over(head.hips), knees: head.knees?.map(over), feet: head.feet?.map(over) }
}

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d', { willReadFrequently: true })
  return canvas
}
function canvasFrom({ data, width, height }: Pixels) {
  const canvas = canvasOf(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas
}
function lay(canvas: HTMLCanvasElement, image: CanvasImageSource, from: Cut, to: Cut) {
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height)
}
/** Around everything white on a black canvas; bodyBox() looks for something dark on white. */
function whiteBox(canvas: HTMLCanvasElement): PixelBox | null {
  const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  return bodyBox({ data: data.map((value) => 255 - value), width, height })
}

/** The 3D body as the camera in the room sees it: lines on white, its shape, and the light of a setup on it. */
async function figureInView(config: ApiConfig, read: ReadBody, camera: BodyCamera, width: number, height: number, light?: LightReading) {
  const { normals } = await renderBody(config, read, { normals: { camera, width, height, style: 'normals' } })
  const directions = await pixels(normals)
  return { picture: canvasFrom(outlineBody(directions)), shape: canvasFrom(silhouette(directions)), shading: light && canvasFrom(shading(directions, light)) }
}

/** The figure on white next to the empty room. `cut` is the part of the view that is shot, `seen` the one that the picture shows. */
async function shootInRoom(config: ApiConfig, read: ReadBody, camera: BodyCamera, background: string, width: number, height: number, { cut, seen }: { cut: Cut; seen: Cut }, light?: LightReading): Promise<PosePicture> {
  const figure = await figureInView(config, read, camera, width, height, light)
  const slash = background.lastIndexOf('/')
  const place = await loadImage(await blobToDataUrl(await comfyFile(config, { filename: background.slice(slash + 1), subfolder: background.slice(0, Math.max(0, slash)), type: 'input' })))
  const show = (image: HTMLCanvasElement | HTMLImageElement, part: Cut, w: number, h: number) => {
    const canvas = canvasOf(w, h)
    // The picture of a room has its own number of pixels.
    const [across, down] = [image.width / width, image.height / height]
    lay(canvas, image, { x: part.x * across, y: part.y * down, width: part.width * across, height: part.height * down }, { x: 0, y: 0, width: w, height: h })
    return canvas
  }
  const box = whiteBox(show(figure.shape, cut, PLATE.width, PLATE.height))
  if (!box) throw new Error('No body found')
  const spot = personCut(box, PLATE.width, PLATE.height)
  const zoom = cut.width / PLATE.width
  const near = { x: cut.x + spot.x * zoom, y: cut.y + spot.y * zoom, width: spot.width * zoom, height: spot.height * zoom }
  const where = pastePlace(near, seen)
  if (!where) throw new Error('No body found')
  const plate = show(place, seen, PLATE.width, PLATE.height)
  if (light) {
    const context = plate.getContext('2d')!
    const { data } = dimRoom(context.getImageData(0, 0, PLATE.width, PLATE.height), light)
    context.putImageData(new ImageData(new Uint8ClampedArray(data), PLATE.width, PLATE.height), 0, 0)
  }
  return {
    url: show(figure.picture, near, CARD.width, CARD.height).toDataURL('image/png'),
    room: {
      plate: plate.toDataURL('image/png'), mask: show(figure.shape, seen, PLATE.width, PLATE.height).toDataURL('image/png'), ...where,
      ...(figure.shading && { shading: show(figure.shading, near, CARD.width / 2, CARD.height / 2).toDataURL('image/png') }),
    },
  }
}

/** For the prompt. After the camera moved, the image model has to be told on which side the head of a lying body is, and that a hidden one stays hidden. */
function endsInView(pose: PoseItem, read: ReadBody, camera: BodyCamera): string {
  return [sidesInView(pose, read, camera), read.joints && pose.id.startsWith('upper') && restOf(pose) === 'standing' ? feetWords(read.joints) : '', read.joints && headHidden(read.joints, camera) ? HEAD_HIDDEN : ''].filter(Boolean).join('. ')
}
function sidesInView(pose: PoseItem, read: ReadBody, camera: BodyCamera): string {
  const { head, feet } = read.ends
  if (!isTurned(pose) || !feet.length || restOf(pose) === 'standing') return ''
  const foot = feet.reduce((a, b) => add(a, b)).map((v) => v / feet.length) as Vec3
  const way = head.map((v, i) => v - foot[i]) as Vec3
  // Somebody who sits upright has the head on top, which every model knows.
  if (way[1] > 0.45 * Math.hypot(...way) + 0.1) return ''
  const [right, , back] = camera.axes.map((axis) => dot(axis, way))
  return endWords(right, back)
}

async function place(config: ApiConfig, pose: PoseItem): Promise<PosePicture> {
  const room = pose.room!
  const read = await bodyOf(config, pose)
  const { body } = read
  const spot = spotOf(room, body)
  const steep = steepView(config, pose, body)
  if (steep) {
    const background = await steep.scene()
    const camera = seenFrom(body, spot, steep.camera)
    const [width, height] = [CARD.width * 2, CARD.height * 2]
    return { ...await shootInRoom(config, read, camera, background, width, height, framed(pose, headIn(read, camera, width, height), width, height), room.light), words: endsInView(pose, read, camera) }
  }
  const background = await sceneUpload(config, room)
  const { camera, crop } = placeBody(room.space, body, spot)
  // Large enough that the used part has the size of a pose card.
  const zoom = Math.min(2.5, (CARD_HEIGHT * (pose.framing ? 2 : 1.5)) / (crop.height * room.space.height))
  const width = Math.round((room.space.width * zoom) / 8) * 8, height = Math.round((room.space.height * zoom) / 8) * 8
  const within = { x: crop.x * width, y: crop.y * height, width: crop.width * width, height: crop.height * height }
  return shootInRoom(config, read, camera, background, width, height, framed(pose, headIn(read, camera, width, height), width, height, within), room.light)
}

/** The part of the view that the shot size needs, and the one that a close-up shows. */
function framed({ framing }: PoseItem, head: HeadSpot, width: number, height: number, within: Cut = { x: 0, y: 0, width, height }): { cut: Cut; seen: Cut } {
  if (!framing) return { cut: within, seen: within }
  const { wide, closeUp } = shotCuts(framing, head, width, height, within)
  return { cut: wide, seen: closeUp ? { x: wide.x + closeUp.x * wide.width, y: wide.y + closeUp.y * wide.height, width: closeUp.width * wide.width, height: closeUp.height * wide.height } : wide }
}

const placedKey = ({ room, ...pose }: PoseItem) => JSON.stringify([pose.framing, pose.view?.turn, pose.view?.rise, poseImagePath(pose, false), pose.角度, room!.id, room!.url.length, room!.spot, room!.light])
const placeOnce = (config: ApiConfig, pose: PoseItem) => remember(placed, `${config.providers.comfyui.baseUrl}|${placedKey(pose)}`, () => place(config, pose))

/**
 * Places all poses of a burst. All bodies come first, then the high and low views of the room, so ComfyUI changes its
 * model as rarely as possible. A pose that fails reports it when its own shot starts.
 */
export function prepareRoomPoses(config: ApiConfig, poses: PoseItem[]) {
  const mine = round
  const each = async (work: (pose: PoseItem) => Promise<unknown>) => { for (const pose of poses) if (mine === round) await work(pose).catch(() => {}) }
  preparing = preparing.then(async () => {
    if (poses.some(hasOwnView)) {
      await each((pose) => bodyOf(config, pose))
      await each((pose) => bodyOf(config, pose).then(({ body }) => steepView(config, pose, body)?.scene()))
    }
    await each((pose) => placeOnce(config, pose))
  })
}
/** After a burst was cancelled, only the shot that is being made still needs its place. */
export const stopPreparing = () => { round++ }

/** The pose as a figure on white, seen like in its scene, and the scene to put the person into at the size they really have there. */
export async function roomPoseImage(config: ApiConfig, pose: PoseItem): Promise<PosePicture> {
  await preparing
  return placeOnce(config, pose)
}
