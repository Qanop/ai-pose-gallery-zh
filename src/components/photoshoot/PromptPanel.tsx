import { PromptEditor } from '@/components/common/PromptEditor'
import { Section } from '@/components/common/FormSection'
import { useFold } from '@/components/common/useFold'
import { t } from '@/i18n'
import { patchSet, type PoseSet, shotOptions } from '@/lib/photoshoot'
import { canSplitSteps, promptFamily, promptSteps, shotPromptTemplate } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { updatePhotoshoot } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'

/** One prompt for the whole group; the slots are filled in per pose. */
export function PromptPanel({ set }: { set: PoseSet | null }) {
  const { recipe, apiConfig } = useStudio()
  const family = promptFamily(apiConfig)
  const edited = set?.prompts?.[family]
  const automatic = shotPromptTemplate(recipe, apiConfig, shotOptions(set))
  const splitting = canSplitSteps(recipe, apiConfig)
  const twoSteps = promptSteps(edited ?? automatic)[1] !== undefined
  const fold = useFold('burst-prompt', false)
  const summary = [edited === undefined ? t('自动生成') : t('已手动修改'), splitting && (twoSteps ? t('身体准确（两步）') : t('快速（一步）'))].filter(Boolean).join(' · ')
  return (
    <Section
      title={t('连拍提示词')}
      fold={{ ...fold, summary }}
      desc={t('整组共用。{pose} 会换成每个姿势的描述，{scene} 会换成拍摄场景。', { pose: '{pose}', scene: '{scene}' })}
      className="@lg/section:grid-cols-1"
      actions={set && splitting && (
        <div role="group" aria-label={t('身体控制')} className="inline-flex rounded-lg bg-background p-0.5">
          {([[2, t('身体准确（两步）')], [1, t('快速（一步）')]] as const).map(([steps, label]) => {
            const on = twoSteps === (steps === 2)
            return (
              <button key={steps} type="button" aria-pressed={on} onClick={() => {
                if (on) return
                // The prompt itself says how many steps there are, so an edited one makes room for the automatic one.
                if (edited) void recordPrompt(`burst:${family}`, edited)
                void updatePhotoshoot((state) => patchSet(state, set.id, { steps, prompts: { ...set.prompts, [family]: undefined } }))
              }} className={cn('rounded-md px-3 py-1.5 text-xs font-medium transition', on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{label}</button>
            )
          })}
        </div>
      )}
    >
      {splitting && <p className="text-xs text-muted-foreground">{twoSteps ? t('先让人物穿素色衣服摆好姿势，再换上服装：肢体更准确，时间约两倍。「---」上方是第一步，下方是第二步。') : t('姿势与服装一次完成：更快，但坐姿与蹲姿可能出现多余的腿。')}</p>}
      <PromptEditor
        key={`${set?.id}:${family}`}
        scope={`burst:${family}`}
        kind="shot"
        family={family}
        value={edited ?? automatic}
        automatic={automatic}
        label={t('连拍提示词')}
        disabled={!set}
        onChange={(text) => { if (set) void updatePhotoshoot((state) => patchSet(state, set.id, { prompts: { ...state.sets.find((item) => item.id === set.id)?.prompts, [family]: text ?? undefined } })) }}
      />
      {edited !== undefined && <p className="text-xs text-muted-foreground">{t('已手动修改：更换模特、服装或风格后不会自动更新，可点「重置」恢复。')}</p>}
    </Section>
  )
}
