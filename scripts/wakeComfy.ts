// Wakes the computer that runs ComfyUI (Wake-on-LAN). Used by the dev and preview server only.
import { createSocket } from 'node:dgram'
import { connect } from 'node:net'

/** `wake` in dev.local.json. The broadcast address of the network helps when this computer has several networks. */
export interface WakeSettings { mac: string; broadcast?: string }
/** 'off': nothing to wake is set up; 'silent': the signal was sent, but ComfyUI did not answer in time. */
export type WakeState = 'awake' | 'silent' | 'off'

const EVERYONE = '255.255.255.255'

export function magicPacket(mac: string): Buffer {
  const digits = mac.replace(/[:-]/g, '')
  if (!/^[0-9a-f]{12}$/i.test(digits)) throw new Error('dev.local.json: wake.mac must look like 00:11:22:33:44:55')
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array<Buffer>(16).fill(Buffer.from(digits, 'hex'))])
}

/** Never fails: away from home there may be no such network, and then nobody answers. */
export function sendWake({ mac, broadcast }: WakeSettings, port = 9): Promise<void> {
  const packet = magicPacket(mac)
  const targets = [...new Set([broadcast || EVERYONE, EVERYONE])]
  return new Promise((resolve) => {
    const socket = createSocket('udp4')
    let open = targets.length
    const close = () => { socket.close(); resolve() }
    socket.once('error', close)
    socket.bind(0, () => {
      socket.setBroadcast(true)
      for (const target of targets) socket.send(packet, port, target, () => { if (--open === 0) close() })
    })
  })
}

export function isListening(url: string, timeoutMs = 1500): Promise<boolean> {
  const { hostname, port, protocol } = new URL(url)
  return new Promise((resolve) => {
    const socket = connect({ host: hostname.replace(/^\[|\]$/g, ''), port: Number(port) || (protocol === 'https:' ? 443 : 80) })
    const end = (answer: boolean) => { socket.destroy(); resolve(answer) }
    socket.setTimeout(timeoutMs, () => end(false))
    socket.once('connect', () => end(true))
    socket.once('error', () => end(false))
  })
}

interface Waker { isUp: () => Promise<boolean>; send?: () => Promise<void>; limitMs?: number; everyMs?: number }
/** Repeats the signal until ComfyUI answers: a sleeping network card can miss a single one. Calls at the same time share one attempt. */
export function createWaker({ isUp, send, limitMs = 60_000, everyMs = 3000 }: Waker): () => Promise<WakeState> {
  let running: Promise<WakeState> | null = null
  const wake = async (): Promise<WakeState> => {
    if (!send) return 'off'
    if (await isUp()) return 'awake'
    const until = Date.now() + limitMs
    while (Date.now() < until) {
      await send()
      await new Promise((resolve) => setTimeout(resolve, everyMs))
      if (await isUp()) return 'awake'
    }
    return 'silent'
  }
  return () => (running ??= wake().finally(() => { running = null }))
}

/** Only this site's own pages may wake the computer, not any page that is open in the browser. */
export function isOwnPage(headers: { origin?: string; host?: string }): boolean {
  try { return Boolean(headers.host) && new URL(headers.origin ?? '').host === headers.host } catch { return false }
}
