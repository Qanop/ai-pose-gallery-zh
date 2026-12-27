// What an outfit picture shows, in English. The names in the library are too short and partly wrong ("blue camisole" for a
// white top under a sheer blue blouse), and an image model follows them more than the picture.
import { englishCostumeName } from '@/i18n'
import { onlyShoes } from '@/lib/framing'
import type { CostumeItem } from '@/types/gallery'

export const outfitKey = (item: Pick<CostumeItem, 'id' | 'selectedView'>) => (item.selectedView && item.selectedView !== 'front' ? `${item.id}:${item.selectedView}` : item.id)

let known: Record<string, string> = {}
/** Filled from the saved descriptions; a prompt is built without waiting for them. */
export const setKnownOutfits = (words: Record<string, string>) => { known = words }

/** Written by a person or by the vision model; '' when neither has. */
export const outfitDescription = (item: CostumeItem) => (known[outfitKey(item)] ?? (item.source === 'upload' ? item.关键词 : '')).trim()

/** Without a description the picture speaks for itself. Only the shoes need words: bare feet of the mannequin show through. */
export const outfitWords = (item: CostumeItem) => outfitDescription(item) || (item.source === 'upload' ? '' : onlyShoes(englishCostumeName(item)))
