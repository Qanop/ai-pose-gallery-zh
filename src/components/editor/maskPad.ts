import { type Mask, resizeMask } from '@/lib/swapPicture'

const SIDE = 1024
const COLOR = '#ff3b6b'
const UNDO = 12

/** What was painted with the brush. Lives outside of React, so painting stays fast on large photos. */
export class MaskPad {
  readonly canvas = document.createElement('canvas')
  private past: ImageData[] = []
  private listeners = new Set<() => void>()
  /** Changes with every stroke. */
  version = 0
  empty = true

  constructor(width: number, height: number) {
    const scale = SIDE / Math.max(width, height)
    this.canvas.width = Math.max(1, Math.round(width * scale))
    this.canvas.height = Math.max(1, Math.round(height * scale))
  }
  private get pen() { return this.canvas.getContext('2d', { willReadFrequently: true })! }
  private changed() {
    const { data } = this.pen.getImageData(0, 0, this.canvas.width, this.canvas.height)
    this.empty = true
    for (let i = 3; i < data.length; i += 4) if (data[i] > 60) { this.empty = false; break }
    this.version++
    this.listeners.forEach((listener) => listener())
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.version
  get canUndo() { return this.past.length > 0 }

  begin() { this.past = [...this.past.slice(1 - UNDO), this.pen.getImageData(0, 0, this.canvas.width, this.canvas.height)] }
  /** Points and size as shares of the picture; the size of its long side. */
  line(from: { x: number; y: number }, to: { x: number; y: number }, size: number, erase: boolean) {
    const pen = this.pen, { width, height } = this.canvas
    pen.save()
    pen.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
    pen.strokeStyle = COLOR; pen.lineCap = 'round'; pen.lineJoin = 'round'; pen.lineWidth = Math.max(2, size * Math.max(width, height))
    pen.beginPath(); pen.moveTo(from.x * width, from.y * height); pen.lineTo(to.x * width + 0.01, to.y * height); pen.stroke()
    pen.restore()
  }
  end() { this.changed() }
  undo() { const last = this.past.pop(); if (last) { this.pen.putImageData(last, 0, 0); this.changed() } }
  clear() { this.begin(); this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); this.changed() }
  /** After the strokes were used: undo then means the edit, not the brush. */
  finish() { this.past = []; this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); this.changed() }
  /** The person, or with `inverse` everything else. */
  fill(mask: Mask, inverse: boolean) {
    this.begin()
    const { width, height } = this.canvas, { data } = resizeMask(mask, width, height), image = this.pen.createImageData(width, height)
    for (let i = 0; i < data.length; i++) { image.data[i * 4] = 255; image.data[i * 4 + 1] = 59; image.data[i * 4 + 2] = 107; image.data[i * 4 + 3] = (inverse ? 1 - data[i] : data[i]) * 255 }
    this.pen.putImageData(image, 0, 0)
    this.changed()
  }
  read(): Mask | null {
    if (this.empty) return null
    const { width, height } = this.canvas, { data } = this.pen.getImageData(0, 0, width, height)
    return { data: Float32Array.from({ length: width * height }, (_, i) => data[i * 4 + 3] / 255), width, height }
  }
}
