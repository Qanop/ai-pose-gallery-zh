import { PromptEditor } from '@/components/common/PromptEditor'
import { Section } from '@/components/common/FormSection'
import { useFold } from '@/components/common/useFold'
import { t } from '@/i18n'
import { groupTemplate, ownPrompt, patchSet, type PoseSet } from '@/lib/photoshoot'
import { promptFamily } from '@/lib/shotPrompt'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'

/** One prompt for the whole group; the slots are filled in per pose. */
export function PromptPanel({ set }: { set: PoseSet | null }) {
  const { recipe, apiConfig } = useStudio()
  const family = promptFamily(apiConfig)
  const edited = ownPrompt(set, family)
  // Prompts with the removed step that put gray clothes on first are not used any more.
  const outdated = set?.prompts?.[family] !== edited
  const automatic = groupTemplate(recipe, apiConfig, set)
  const fold = useFold('burst-prompt', false)
  const summary = edited === undefined ? t('自动生成') : t('已手动修改')
  return (
    <Section
      title={t('连拍提示词')}
      fold={{ ...fold, summary }}
      desc={t('整组共用。{pose} 会换成每个姿势的描述，{scene} 会换成拍摄场景，{light} 会换成所选布光。', { pose: '{pose}', scene: '{scene}', light: '{light}' })}
      className="@lg/section:grid-cols-1"
    >
      {outdated && <p className="text-xs text-muted-foreground">{t('旧提示词含有已移除的「先穿灰色衣服」步骤，因此改用自动提示词。原文仍保存在提示词历史中。')}</p>}
      <PromptEditor
        key={`${set?.id}:${family}`}
        scope={`burst:${family}`}
        kind="shot"
        family={family}
        value={edited ?? automatic}
        automatic={automatic}
        label={t('连拍提示词')}
        disabled={!set}
        onChange={(text) => {
          if (!set) return
          const old = set.prompts?.[family]
          if (outdated && old) void recordPrompt(`burst:${family}`, old)
          void updatePhotoshoot((state) => patchSet(state, set.id, { prompts: { ...state.sets.find((item) => item.id === set.id)?.prompts, [family]: text ?? undefined } }))
        }}
      />
      {edited !== undefined && <p className="text-xs text-muted-foreground">{t('已手动修改：更换模特、服装或风格后不会自动更新，可点「重置」恢复。')}</p>}
    </Section>
  )
}
