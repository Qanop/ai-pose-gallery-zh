import { batchIndex } from '@/lib/generationBatch'
import type { JobTarget } from '@/lib/photoshoot'
import { useStudio } from '@/store/studioStore'

export type JobState = 'active' | 'failed' | 'queued'

/** Unfinished photoshoot jobs, current one first. */
export function useQueue() {
  const { batch, jobs } = useStudio()
  const pending = batch ? jobs.slice(batchIndex(batch)) : []
  const current: JobState = batch?.status === 'failed' ? 'failed' : batch?.status === 'paused' ? 'queued' : 'active'
  /** States of the pending jobs that match, in queue order. */
  const statesOf = (match: (target: JobTarget) => boolean): JobState[] =>
    pending.flatMap((job, i) => (match(job.target) ? [i === 0 ? current : 'queued'] : []))
  return { statesOf }
}
