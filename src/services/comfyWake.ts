// Wakes the computer behind the /comfy proxy when it sleeps. Call this only for work the user asked for:
// checks that run by themselves would keep that computer awake for as long as a tab is open.
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { normalizeComfyBase } from '@/services/aiShared'

/** Where the browser remembers which models ComfyUI has. */
export const COMFY_SEEN_KEY = 'comfy-models-seen'
const ENDPOINT = '/api/comfy-wake'
const TOAST_ID = 'comfy-wake'
const isProxied = (baseUrl: string) => normalizeComfyBase(baseUrl) === '/comfy'

export class ComfyAsleepError extends Error {
  readonly kind = 'asleep'
}

const awakeListeners = new Set<() => void>()
/** Runs after the computer was woken, so what could not be checked before can be checked again. */
export function onComfyAwake(listener: () => void) {
  awakeListeners.add(listener)
  return () => { awakeListeners.delete(listener) }
}

interface ProxyInfo { configured?: boolean; target?: string }
let info: Promise<ProxyInfo> | undefined
/** Where the dev server sends /comfy, and whether it knows how to wake that computer. */
export async function comfyProxyInfo(baseUrl: string): Promise<ProxyInfo> {
  if (!isProxied(baseUrl)) return {}
  info ??= fetch(ENDPOINT).then((res) => res.json()).catch(() => {
    info = undefined // Asked again next time: the dev server may only have been restarting.
    return {}
  })
  return info
}
export const canWakeComfy = async (baseUrl: string) => (await comfyProxyInfo(baseUrl)).configured === true

let waking: Promise<void> | null = null
async function wake() {
  // An awake ComfyUI answers at once; only a real wait is worth a message.
  let shown = false
  const timer = setTimeout(() => {
    shown = true
    toast.loading(t('正在唤醒运行 ComfyUI 的电脑，最多需要一分钟…'), { id: TOAST_ID })
  }, 2000)
  let state: string | undefined
  try {
    state = await fetch(ENDPOINT, { method: 'POST' }).then((res) => res.json()).then((answer) => answer?.state)
  } catch { /* Without an answer the next request reports the problem. */ }
  clearTimeout(timer)
  if (state === 'awake' && shown) {
    toast.success(t('电脑已唤醒，ComfyUI 已连接'), { id: TOAST_ID })
    awakeListeners.forEach((listener) => listener())
  } else if (shown) toast.dismiss(TOAST_ID)
  if (state === 'refused') throw new ComfyAsleepError(t('唤醒助手拒绝了本机的请求，电脑没有被唤醒。请在助手的允许列表中加入本机。'))
  if (state === 'silent') throw new ComfyAsleepError(t('已发送唤醒信号，但 ComfyUI 没有响应。请确认：那台电脑接着电源和网线，本机连着同一个家庭网络，并且 ComfyUI 正在运行。'))
}

/** Resolves when ComfyUI answers or when there is nothing to wake; throws ComfyAsleepError when the computer stays silent. */
export async function wakeComfy(baseUrl: string): Promise<void> {
  if (!(await canWakeComfy(baseUrl))) return
  await (waking ??= wake().finally(() => { waking = null }))
}
