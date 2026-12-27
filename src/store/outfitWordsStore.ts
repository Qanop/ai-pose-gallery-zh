import { t } from '@/i18n'
import { outfitDescription, outfitKey, setKnownOutfits } from '@/lib/outfitWords'
import { promptFamily } from '@/lib/shotPrompt'
import { effectiveRecipe } from '@/services/aiShared'
import type { ApiConfig, CostumeItem, RecipeState } from '@/types/gallery'
import { createPersistedStore } from './persistedStore'
import { spaceService, track } from './spaceWork'

const words = createPersistedStore<Record<string, string>>('pose_atlas_outfit_words_v1', {})

/** Re-renders when a description changes; the prompt itself reads it through outfitWords(). */
export function useOutfitWords() {
  const { state, loaded } = words.use()
  setKnownOutfits(state)
  return loaded
}

/** An emptied field stays empty: the picture then speaks for itself. */
export async function saveOutfitWords(item: CostumeItem, text: string) {
  const saved = words.update((all) => ({ ...all, [outfitKey(item)]: text }))
  setKnownOutfits(words.get())
  await saved
}

export const outfitWorkKey = (item: CostumeItem) => `outfit:${outfitKey(item)}`

/** Puts the outfit picture into words where ComfyUI has the model for it. */
export const describeOutfit = (config: ApiConfig, item: CostumeItem) => track([outfitWorkKey(item)], async () => {
  const { canDescribe, describePicture } = await spaceService()
  if (await canDescribe(config)) await saveOutfitWords(item, await describePicture(config, item.预览图 || item.原图 || item.缩略图, 'worn', 'en'))
}, (reason) => t('自动描述失败：{reason}', { reason }))

/** Before the first shot of an outfit: later ones find the words here. */
export async function knowOutfit(config: ApiConfig, recipe: RecipeState) {
  const { costume } = effectiveRecipe(recipe)
  if (!costume || promptFamily(config) !== 'flux') return
  await words.ready()
  setKnownOutfits(words.get())
  if (outfitKey(costume) in words.get() || outfitDescription(costume)) return
  await describeOutfit(config, costume)
}
