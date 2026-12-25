// Runs the 3D body workflow on ComfyUI: a picture goes in, the same body from any camera comes out.
import {
  type BodyReading, type BodyRender, BODY_LOADER, bodyWorkflow, type Dots, DOT_COLORS, type PixelBox, PROBE, PROBE_CAMERAS, readBody,
} from '@/lib/bodyCamera'
import { blobToDataUrl, comfyFetch, uploadImageToComfy } from '@/services/aiGenerator'
import { loadImage } from '@/services/aiShared'
import type { ApiConfig } from '@/types/gallery'

const WAIT_MS = 5 * 60_000

/** Whether this ComfyUI has a node together with its model file. Asked once per page visit when the answer is yes. */
const found = new Set<string>()
export async function hasComfyModel(config: ApiConfig, { node, input, file }: { node: string; input: string; file: string }): Promise<boolean> {
  if (config.activeProvider !== 'comfyui') return false
  const { baseUrl, apiKey } = config.providers.comfyui
  const key = `${baseUrl}|${node}|${file}`
  if (found.has(key)) return true
  try {
    const res = await comfyFetch(baseUrl, `/object_info/${node}`, {}, apiKey, 8000)
    const spec = res.ok ? (await res.json())?.[node]?.input?.required?.[input] : undefined
    const files: string[] = Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options ?? []
    if (files.some((name) => name.split(/[\\/]/).pop() === file)) found.add(key)
  } catch { /* An offline ComfyUI is reported by the next request that needs it. */ }
  return found.has(key)
}
export const canReadBodies = (config: ApiConfig) => hasComfyModel(config, BODY_LOADER)

/** Runs a workflow outside the image queue and returns what each named node saved. */
export async function runComfyWorkflow(config: ApiConfig, workflow: Record<string, unknown>): Promise<Record<string, any>> {
  const { baseUrl, apiKey } = config.providers.comfyui
  const res = await comfyFetch(baseUrl, '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: workflow }) }, apiKey, 60_000)
  const answer = await res.json().catch(() => null)
  if (!res.ok || !answer?.prompt_id) throw new Error(`[ComfyUI] ${answer?.error?.message ?? `HTTP ${res.status}`}`)
  const until = Date.now() + WAIT_MS
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const history = await comfyFetch(baseUrl, `/history/${answer.prompt_id}`, {}, apiKey, 15_000).then((item) => item.json()).catch(() => null)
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

export const uploadToComfy = (config: ApiConfig, src: string, prefix: string) =>
  uploadImageToComfy(config.providers.comfyui.baseUrl, src, prefix, config.providers.comfyui.apiKey)

async function renderAll(config: ApiConfig, image: string, tilt: number, renders: Record<string, BodyRender>): Promise<Record<string, string>> {
  const outputs = await runComfyWorkflow(config, bodyWorkflow(image, tilt, renders))
  return Object.fromEntries(await Promise.all(Object.keys(renders).map(async (name) => {
    const file = outputs[name]?.images?.[0]
    if (!file) throw new Error('[ComfyUI] no image')
    return [name, await blobToDataUrl(await comfyFile(config, file))] as const
  })))
}

async function pixels(url: string): Promise<ImageData> {
  const image = await loadImage(url)
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

export function findDots({ data, width }: Pick<ImageData, 'data' | 'width'>): Dots {
  const sums = Object.entries(DOT_COLORS).map(([name, color]) => ({ name, color, x: 0, y: 0, n: 0 }))
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] + data[i + 1] + data[i + 2] < 200) continue
    for (const sum of sums) {
      if (Math.abs(data[i] - sum.color[0]) > 12 || Math.abs(data[i + 1] - sum.color[1]) > 12 || Math.abs(data[i + 2] - sum.color[2]) > 12) continue
      sum.x += (i / 4) % width; sum.y += Math.floor(i / 4 / width); sum.n++
    }
  }
  return Object.fromEntries(sums.filter((sum) => sum.n > 0).map((sum) => [sum.name, [sum.x / sum.n, sum.y / sum.n]]))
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

/** Uploads a picture of one person and measures the body in it. */
export async function readBodyFrom(config: ApiConfig, picture: string, tilt: number): Promise<{ image: string; body: BodyReading }> {
  const image = await uploadToComfy(config, picture, 'studio_body')
  const size = { width: PROBE.width, height: PROBE.height }
  const views = await renderAll(config, image, tilt, {
    frontDots: { camera: PROBE_CAMERAS.front, style: 'dots', ...size }, sideDots: { camera: PROBE_CAMERAS.side, style: 'dots', ...size },
    front: { camera: PROBE_CAMERAS.front, ...size }, side: { camera: PROBE_CAMERAS.side, ...size },
  })
  const [frontDots, sideDots, front, side] = await Promise.all([views.frontDots, views.sideDots, views.front, views.side].map(pixels))
  const [a, b] = [bodyBox(front), bodyBox(side)]
  if (!a || !b) throw new Error('No body found')
  return { image, body: readBody(tilt, { front: findDots(frontDots), side: findDots(sideDots) }, { front: a, side: b }) }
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

/** Pose pictures and depth maps of the body from the given cameras. */
export async function bodyCards(config: ApiConfig, image: string, tilt: number, cameras: BodyRender['camera'][]): Promise<{ url: string; depth: string }[]> {
  const views = await renderAll(config, image, tilt, Object.fromEntries(cameras.flatMap((camera, i) => [[`view${i}`, { camera, ...VIEW }], [`depth${i}`, { camera, style: 'depth' as const, ...VIEW }]])))
  return Promise.all(cameras.map((_, i) => toCards(views[`view${i}`], views[`depth${i}`])))
}
