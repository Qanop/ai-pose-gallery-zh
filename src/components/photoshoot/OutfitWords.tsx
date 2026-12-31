import { LoaderCircleIcon, ScanTextIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { DESCRIPTION_LIMIT } from '@/lib/describe'
import { outfitDescription } from '@/lib/outfitWords'
import { describeOutfit, outfitWorkKey, saveOutfitWords } from '@/store/outfitWordsStore'
import { useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import type { ApiConfig, CostumeItem } from '@/types/gallery'

/** The image model follows these words more than the picture, so they can be corrected here. */
export function OutfitWords({ item, config }: { item: CostumeItem; config: ApiConfig }) {
  const canDescribe = useSpaceModel(config, 'words')
  const busy = Boolean(useSpaceWork()[outfitWorkKey(item)])
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="outfit-words" className="text-sm font-medium">{t('服装描述')}</label>
        {canDescribe && (
          <Button size="sm" variant="ghost" className="min-h-9 bg-background" disabled={busy} onClick={() => void describeOutfit(config, item)}>
            {busy ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <ScanTextIcon />}{busy ? t('正在描述…') : t('按图片重写')}
          </Button>
        )}
      </div>
      <Textarea id="outfit-words" rows={5} className="bg-background text-[0.8125rem] leading-relaxed" maxLength={DESCRIPTION_LIMIT.worn} value={outfitDescription(item)} disabled={busy}
        placeholder={canDescribe ? t('首次连拍时自动填写。') : t('用英文写下每件衣服的颜色、材质与款式。')} onChange={(event) => void saveOutfitWords(item, event.target.value)} />
      <p className="text-xs text-muted-foreground">{t('模型更听从这段文字，而不是图片：写错的颜色或袖长会出现在成片里。')}</p>
    </div>
  )
}
