import { LayersIcon } from 'lucide-react'
import { EncoderPicker } from '@/components/studio/EncoderPicker'
import { LoraPicker } from '@/components/studio/LoraPicker'
import { t } from '@/i18n'
import { lorasFor } from '@/lib/loras'
import { KLEIN } from '@/services/swapPlace'
import { useStudio } from '@/store/studioStore'

/** Styles for everything the image model draws in the editor. */
export function LoraFold() {
  const { apiConfig } = useStudio()
  const active = lorasFor(KLEIN, apiConfig.comfyuiParams.loras).filter(({ on }) => on !== false).length
  return (
    <details className="rounded-xl bg-background p-3">
      <summary className="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-medium"><LayersIcon className="size-4 text-muted-foreground" />{active ? t('风格 LoRA（{n} 个启用）', { n: active }) : t('风格 LoRA（可选）')}</summary>
      <div className="mt-3 space-y-4"><LoraPicker workflow={KLEIN} /><EncoderPicker workflow={KLEIN} /></div>
    </details>
  )
}
