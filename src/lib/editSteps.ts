// Every change of a photo is a new picture. Nothing is lost: any earlier one can be opened again and changed in another way.
import type { Spot } from '@/lib/moveObject'
import type { SwapPlan } from '@/lib/swapPlan'

export type StepKind = 'photo' | 'place' | 'fix' | 'light' | 'effects' | 'object' | 'adjust' | 'pose' | 'angle' | 'frame' | 'move'
export interface EditStep {
  id: string
  kind: StepKind
  name: string
  width: number
  height: number
  /** The picture it was made from. */
  from?: string
  /** Outline and camera of the person are saved under this name, shared by all steps that keep the person in place. */
  cut: string
  /** The same for the directions of all surfaces. */
  surfaces: string
  /** A new place can be drawn again, and its light on the person can be changed later. */
  place?: { plan: SwapPlan; light: number; same: number }
  /** Something that was picked up from this picture, or put down in it. It can be moved again. */
  lift?: string
  spot?: Spot
  /** Counts up when the picture was put together again. */
  version: number
}
export interface EditPhoto { id: string; name: string; steps: EditStep[]; current: string }

export const stepOf = (photo: EditPhoto): EditStep => photo.steps.find(({ id }) => id === photo.current) ?? photo.steps[0]

/** Continues from the new step only when nobody opened another one in the meantime. */
export function withStep(photo: EditPhoto, step: EditStep): EditPhoto {
  return { ...photo, steps: [...photo.steps, step], current: !step.from || photo.current === step.from ? step.id : photo.current }
}
export const undoTo = (photo: EditPhoto) => { const { from } = stepOf(photo); return photo.steps.find(({ id }) => id === from)?.id }
export const redoTo = (photo: EditPhoto) => photo.steps.findLast(({ from }) => from === photo.current)?.id

/** The first picture stays. Steps made from a removed one belong to the one before it. */
export function withoutStep(photo: EditPhoto, id: string): EditPhoto {
  const gone = photo.steps.find((step) => step.id === id)
  if (!gone || gone.id === photo.steps[0].id) return photo
  const steps = photo.steps.filter((step) => step.id !== id).map((step) => (step.from === id ? { ...step, from: gone.from, place: undefined } : step))
  return { ...photo, steps, current: photo.current === id ? steps.find((step) => step.id === gone.from)?.id ?? steps[0].id : photo.current }
}

/** Shared files that no step needs any more. */
export const unused = (before: EditPhoto, after: EditPhoto | undefined, key: 'cut' | 'surfaces' | 'lift'): string[] => {
  const needed = new Set(after?.steps.map((step) => step[key]))
  return [...new Set(before.steps.map((step) => step[key]))].filter((name) => name !== undefined && !needed.has(name)) as string[]
}
