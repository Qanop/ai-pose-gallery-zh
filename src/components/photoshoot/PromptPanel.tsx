import { CopyIcon, RotateCcwIcon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { patchSet, type PoseSet } from '@/lib/photoshoot'
import { promptFamily, shotPromptTemplate } from '@/lib/shotPrompt'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'

/** One prompt for the whole group; the slots are filled in per pose. */
export function PromptPanel({ set }: { set: PoseSet | null }) {
  const { recipe, apiConfig } = useStudio()
  const family = promptFamily(apiConfig)
  const edited = set?.prompts?.[family]
  const prompt = edited ?? shotPromptTemplate(recipe, apiConfig)
  const save = (text?: string) => {
    if (set) void updatePhotoshoot((state) => patchSet(state, set.id, { prompts: { ...set.prompts, [family]: text } }))
  }
  return (
    <Section
      title={t('5. 连拍提示词')}
      desc={t('整组共用。{pose} 会换成每个姿势的描述，{scene} 会换成拍摄场景。', { pose: '{pose}', scene: '{scene}' })}
      className="@lg/section:grid-cols-1"
      actions={
        <>
          <Button variant="ghost" size="sm" disabled={edited === undefined} onClick={() => save()}><RotateCcwIcon />{t('重置')}</Button>
          <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard.writeText(prompt); toast.success(t('已复制')) }}><CopyIcon />{t('复制')}</Button>
        </>
      }
    >
      <Textarea value={prompt} disabled={!set} rows={10} aria-label={t('5. 连拍提示词')} className="bg-background font-mono text-xs leading-relaxed" onChange={(e) => save(e.target.value)} />
      {edited !== undefined && <p className="text-xs text-muted-foreground">{t('已手动修改：更换模特、服装或风格后不会自动更新，可点「重置」恢复。')}</p>}
    </Section>
  )
}
