// The list of computers that can run ComfyUI. The dev server keeps it in dev.local.json and sends /comfy to the active one.
const ENDPOINT = '/api/comfy-computers'

export interface ComfyComputer { name: string; url: string; wake?: { mac?: string; broadcast?: string; helper?: string } }
/** `locked`: the address was typed for this run (COMFYUI_URL), so the list has no effect. */
export interface ComfyComputers { computers: ComfyComputer[]; active: number; locked: boolean }

/** null on a published site, which has no dev server. */
export async function loadComfyComputers(): Promise<ComfyComputers | null> {
  try {
    const answer = await fetch(ENDPOINT).then((res) => res.json())
    return Array.isArray(answer?.computers) ? answer : null
  } catch { return null }
}

export type ComputerField = 'name' | 'url' | 'mac' | 'helper'
export async function saveComfyComputers(computers: ComfyComputer[], active: number): Promise<{ saved: ComfyComputers } | { field?: ComputerField; status: number }> {
  const res = await fetch(ENDPOINT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ computers, active }) })
  const answer = await res.json().catch(() => null)
  return res.ok ? { saved: answer } : { field: answer?.field, status: res.status }
}
