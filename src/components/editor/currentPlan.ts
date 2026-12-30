import { t } from '@/i18n'
import type { SceneItem } from '@/lib/photoshoot'
import { joinWords, PLACE_CHANGES, PLACE_IDEAS, type SwapPlan } from '@/lib/swapPlan'
import type { PlaceChoice } from '@/store/editorStore'

/** What the present choices ask for, and how the result is called. Null while something is missing. */
export function currentPlan(state: PlaceChoice, scenes: SceneItem[]): { plan: SwapPlan; name: string; scene?: SceneItem } | null {
  const changes = joinWords(state.changes, state.extra)
  const changed = [...PLACE_CHANGES.filter(({ id }) => state.changes.includes(id)).map(({ label }) => t(label)), state.extra.trim()].filter(Boolean).join(', ')
  if (state.from === 'scene') {
    const scene = scenes.find(({ id }) => id === state.sceneId)
    return scene ? { plan: { from: 'scene', scene: { id: scene.id, name: scene.name }, words: changes, adjust: state.adjust }, name: [scene.name, changed].filter(Boolean).join(' · '), scene } : null
  }
  if (state.from === 'same') return changes ? { plan: { from: 'same', words: changes }, name: changed } : null
  const idea = PLACE_IDEAS.find(({ id }) => id === state.idea)
  const own = state.words.trim().replace(/[.。\s]+$/, '')
  const words = [idea?.words, own].filter(Boolean).join(', ')
  return words ? { plan: { from: 'words', words }, name: [idea && t(idea.label), own].filter(Boolean).join(' · ') } : null
}
