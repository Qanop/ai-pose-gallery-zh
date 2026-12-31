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

const LONG = /\s*\b(?:(?:to|with an?)\s+)?(?:ankle|floor|full)-length(?:\s+hem)?\b/i
const SKIRT = /\b(?:skirt|dress|gown|hakama)\b/i
const SHORT = /\b(?:mini|short|knee-length)\b/i

/** The mannequin shows its legs, so "ankle-length" alone still becomes a mini skirt. What the skirt covers has to be said. */
export const longHems = (words: string) => (/\bslit\b/i.test(words) ? words : words.split(', ').map((part) => {
  if (!SKIRT.test(part) || SHORT.test(part) || !(LONG.test(part) || /\bhakama\b/i.test(part)) || /covers the legs/i.test(part)) return part
  return `long ${part.replace(LONG, '').trim().replace(/^long /i, '')} that covers the legs down to the ankles`
}).join(', '))

/** Without a description the picture speaks for itself. Only the shoes need words: bare feet of the mannequin show through. */
export const outfitWords = (item: CostumeItem) => longHems(outfitDescription(item)) || (item.source === 'upload' ? '' : onlyShoes(englishCostumeName(item)))
