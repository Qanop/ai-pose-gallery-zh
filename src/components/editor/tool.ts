import { type DependencyList, useEffect, useState } from 'react'
import type { EditPhoto, EditStep } from '@/lib/editSteps'
import type { Pixels } from '@/lib/roomCamera'
import type { CutPhoto } from '@/services/swapPlace'
import { spaceService } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'
import type { Brush, CanvasMode } from './EditorCanvas'
import type { MaskPad } from './maskPad'

export interface ToolProps {
  config: ApiConfig
  photo: EditPhoto
  /** All open photos, for the same edit on each. */
  photos: EditPhoto[]
  step: EditStep
  /** The picture of the step. */
  url: string
  /** Undefined while it is looked for, null when there is no person or no model to find them. */
  cut: CutPhoto | null | undefined
  /** ComfyUI has the image model. */
  ready: boolean
  pad: MaskPad
  brush: Brush
  setBrush: (brush: Brush) => void
  setMode: (mode: CanvasMode) => void
  setPreview: (canvas: HTMLCanvasElement | null) => void
  /** What dragging and zooming on the photo changes. */
  setHandlers: (handlers: { onMove?: (dx: number, dy: number) => void; onScale?: (factor: number) => void }) => void
}

/** Sharp enough while a slider moves, and fast. */
export const PREVIEW = 1000

export function usePixels(url: string, side: number): Pixels | undefined {
  const [found, setFound] = useState<{ key: string; picture: Pixels }>()
  const key = `${url}|${side}`
  useEffect(() => {
    let current = true
    if (url) void spaceService().then(({ pixels }) => pixels(url, side)).then((picture) => { if (current) setFound({ key, picture }) }).catch(() => {})
    return () => { current = false }
  }, [key, url, side])
  return found?.key === key ? found.picture : undefined
}

/** Shows what a tool would do. One picture per frame at most; null shows the photo. */
export function usePreview(setPreview: ToolProps['setPreview'], make: () => HTMLCanvasElement | null, deps: DependencyList) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPreview(make()))
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what the picture depends on
  }, deps)
  useEffect(() => () => setPreview(null), [setPreview])
}
