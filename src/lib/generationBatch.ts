export const BATCH_SIZES = [1, 2, 4, 8] as const
export type BatchSize = (typeof BATCH_SIZES)[number]
export type GenerationOutcome = 'saved' | 'failed' | 'stop'

export interface BatchProgress {
  total: number
  saved: number
  /** Failed images the user chose to leave out; absent when there are none. */
  skipped?: number
  status: 'running' | 'pausing' | 'paused' | 'failed' | 'cancelling'
}

/** Position of the image being generated (or waiting for a retry). */
export function batchIndex(progress: BatchProgress): number {
  return progress.saved + (progress.skipped ?? 0)
}

/** Only one request may own the studio's active task record at a time. */
export class GenerationBatch {
  private progress: BatchProgress | null
  private readonly generateOne: (index: number) => Promise<GenerationOutcome>
  private readonly onChange: (progress: BatchProgress | null) => void

  constructor(
    total: number,
    generateOne: (index: number) => Promise<GenerationOutcome>,
    onChange: (progress: BatchProgress | null) => void,
  ) {
    this.progress = { total, saved: 0, status: 'paused' }
    this.generateOne = generateOne
    this.onChange = onChange
  }

  private update(progress: BatchProgress | null) {
    this.progress = progress
    this.onChange(progress)
  }

  /** Append images to a queue that has not finished yet. */
  add(count: number): boolean {
    const current = this.progress
    if (!current || current.status === 'cancelling') return false
    this.update({ ...current, total: current.total + count })
    return true
  }

  pause() {
    const current = this.progress
    if (current?.status === 'running' && batchIndex(current) + 1 < current.total) {
      this.update({ ...current, status: 'pausing' })
    }
  }

  cancel() {
    const current = this.progress
    if (!current) return
    // Finish saving the in-flight image before releasing the queue.
    if (current.status === 'paused' || current.status === 'failed') this.update(null)
    else this.update({ ...current, status: 'cancelling' })
  }

  /** Leave the failed image out and continue with the next one. */
  async skip() {
    const current = this.progress
    if (current?.status !== 'failed') return
    if (batchIndex(current) + 1 === current.total) return this.update(null)
    this.update({ ...current, skipped: (current.skipped ?? 0) + 1, status: 'paused' })
    await this.run()
  }

  async run() {
    if (!this.progress || !['paused', 'failed'].includes(this.progress.status)) return
    this.update({ ...this.progress, status: 'running' })
    while (this.progress) {
      const result = await this.generateOne(batchIndex(this.progress))
      // Read the progress again: images may have been added while this one was in flight.
      const current: BatchProgress = this.progress
      if (result === 'stop' || current.status === 'cancelling') return this.update(null)
      if (result === 'failed') return this.update({ ...current, status: 'failed' })
      if (batchIndex(current) + 1 === current.total) return this.update(null)
      const next = { ...current, saved: current.saved + 1 }
      if (current.status === 'pausing') return this.update({ ...next, status: 'paused' })
      this.update({ ...next, status: 'running' })
    }
  }
}
