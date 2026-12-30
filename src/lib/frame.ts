import type { Box } from '@/lib/editPicture'

export const FRAMES = [
  { id: 'same', label: '原比例' }, { id: '1:1', label: '1:1' }, { id: '4:5', label: '4:5' }, { id: '3:4', label: '3:4' }, { id: '2:3', label: '2:3' }, { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' }, { id: '4:3', label: '4:3' }, { id: '16:9', label: '16:9' },
] as const
export type FrameId = (typeof FRAMES)[number]['id']

/** Smaller than the photo: it is cut. Larger: the model continues it. `x` and `y` from 0 to 1 say which part, or where the photo lies. */
export interface FrameChoice { shape: FrameId; extend: boolean; /** Percent of the largest cut, or free space added on each side. */ zoom: number; x: number; y: number }

export function frameBox({ shape, extend, zoom, x, y }: FrameChoice, width: number, height: number): Box {
  const [a, b] = shape === 'same' ? [width, height] : shape.split(':').map(Number)
  const ratio = a / b
  const inside = Math.min(width, height * ratio), around = Math.max(width, height * ratio)
  const w = extend ? around * (1 + zoom / 50) : inside * Math.min(1, 100 / Math.max(100, zoom)), h = w / ratio
  return { x: Math.round((width - w) * x), y: Math.round((height - h) * y), width: Math.round(w), height: Math.round(h) }
}
