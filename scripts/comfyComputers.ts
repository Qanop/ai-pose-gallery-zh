// The computers that can run ComfyUI, kept in dev.local.json. Used by the dev and preview server only.
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIPv4 } from 'node:net'
import { createWaker, isListening, isOwnPage, magicPacket, signal, type WakeSettings } from './wakeComfy.ts'

export interface Computer { name: string; url: string; wake?: WakeSettings }
/** `comfyuiUrl` and `wake` are the short form for one computer; the settings page writes `computers` and `active`. */
interface DevSettings { port?: number; comfyuiUrl?: string; wake?: WakeSettings; computers?: Computer[]; active?: number }

/** Tells the settings page which field is wrong. */
export class ComputerError extends Error {
  readonly field: 'name' | 'url' | 'mac' | 'broadcast' | 'helper' | 'list'
  constructor(field: ComputerError['field'], message: string) {
    super(`dev.local.json: ${message}`)
    this.field = field
  }
}

/** Accepts what people type: an IP, an IP with a port or a full address. */
export function comfyAddress(text: string, port = '8188', field: 'url' | 'helper' = 'url'): string {
  const typed = text.trim()
  const full = /^[a-z][a-z\d+.-]*:\/\//i.test(typed)
  let url: URL | undefined
  try { url = new URL(full ? typed : `http://${typed}`) } catch { /* Reported below. */ }
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || /\s/.test(typed)) throw new ComputerError(field, `the address must look like http://192.0.2.10:${port}`)
  if (!full && !/:\d+\/?$/.test(typed)) url.port = port
  return url.origin
}

function checked(computer: Computer): Computer {
  const name = String(computer?.name ?? '').trim().slice(0, 60)
  if (!name) throw new ComputerError('name', 'every computer needs a name')
  const url = comfyAddress(String(computer.url ?? ''))
  const mac = String(computer.wake?.mac ?? '').trim()
  const typedHelper = String(computer.wake?.helper ?? '').trim()
  const helper = typedHelper && comfyAddress(typedHelper, '11436', 'helper')
  if (!mac) return { name, url, ...(helper && { wake: { helper } }) }
  try { magicPacket(mac) } catch { throw new ComputerError('mac', 'wake.mac must look like 00:11:22:33:44:55') }
  const broadcast = computer.wake?.broadcast?.trim()
  if (broadcast && !isIPv4(broadcast)) throw new ComputerError('broadcast', 'wake.broadcast must look like 192.0.2.255')
  return { name, url, wake: { mac, ...(broadcast && { broadcast }), ...(helper && { helper }) } }
}

const isThisComputer = (address = '') => /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(address)

export function comfyComputers(file: string, typedUrl = process.env.COMFYUI_URL) {
  const read = (): DevSettings => {
    if (!fs.existsSync(file)) return {}
    try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) { throw new Error(`dev.local.json is not valid JSON: ${(error as Error).message}`) }
  }
  const settings = read()
  // A typing mistake shows at the start, not at the first image.
  let computers = (settings.computers?.length ? settings.computers : [{ name: 'ComfyUI', url: settings.comfyuiUrl || 'http://127.0.0.1:8000', wake: settings.wake }]).map(checked)
  let active = computers[settings.active ?? 0] ? settings.active ?? 0 : 0
  // An address typed for this run may belong to a computer that is not in the list, so nothing is woken.
  const current = (): Computer => (typedUrl ? { name: 'COMFYUI_URL', url: typedUrl } : computers[active])

  const newWaker = () => {
    const { url, wake } = current()
    return createWaker({ isUp: () => isListening(url), send: wake && (() => signal(wake)) })
  }
  let wakeCurrent = newWaker()

  const proxy = {
    target: current().url,
    changeOrigin: true,
    ws: true,
    rewrite: (p: string) => p.replace(/^\/comfy/, '') || '/',
    configure: (server: any, options: any) => {
      // The proxy reads its options again for every request, so a switch needs no restart.
      Object.defineProperty(options, 'target', { get: () => current().url, set: () => {}, enumerable: true, configurable: true })
      // ComfyUI 对带 Origin 的跨源请求做校验，代理转发时去掉浏览器 Origin，按同源请求处理
      server.on('proxyReq', (request: any) => request.removeHeader('origin'))
      server.on('proxyReqWs', (request: any) => request.removeHeader('origin'))
    },
  }

  const list = () => ({ computers, active, locked: Boolean(typedUrl) })
  const save = (next: { computers?: Computer[]; active?: number }) => {
    if (!Array.isArray(next?.computers) || !next.computers.length || next.computers.length > 20 || !next.computers[next.active ?? -1]) throw new ComputerError('list', 'the list of computers is not valid')
    const checkedList = next.computers.map(checked)
    // The port and anything else in the file stays.
    const { comfyuiUrl: _url, wake: _wake, ...rest } = read()
    fs.writeFileSync(file, `${JSON.stringify({ ...rest, computers: checkedList, active: next.active }, null, 2)}\n`)
    computers = checkedList
    active = next.active!
    wakeCurrent = newWaker()
  }

  /** Answers /api/comfy-wake and /api/comfy-computers. */
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const answer = (status: number, body: object) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify(body))
    }
    const own = isOwnPage(req.headers)
    const waking = (req.url ?? '').startsWith('/api/comfy-wake')
    // Browsers send no Origin when a page reads from its own site.
    if (req.method === 'GET') return req.headers.origin && !own ? answer(403, {}) : answer(200, waking ? { configured: Boolean(current().wake), target: current().url } : list())
    if (!own) return answer(403, {})
    if (waking && req.method === 'POST') return answer(200, { state: await wakeCurrent() })
    if (waking || req.method !== 'PUT') return answer(405, {})
    // Other devices on the network may use this site, but not send its requests elsewhere.
    if (!isThisComputer(req.socket.remoteAddress) || typedUrl) return answer(403, {})
    try {
      let body = ''
      for await (const part of req) if ((body += part).length > 20_000) return answer(413, {})
      save(JSON.parse(body))
      answer(200, list())
    } catch (error) {
      answer(error instanceof ComputerError || error instanceof SyntaxError ? 400 : 500, { field: error instanceof ComputerError ? error.field : undefined, message: (error as Error).message })
    }
  }

  return { port: settings.port, proxy, handle }
}
