import { useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { POSE_IDEAS } from '@/lib/editPrompts'
import { runEdit } from '@/store/editorStore'
import { Apply, Chips, Panel } from './parts'
import type { ToolProps } from './tool'

export function PoseTool({ config, photo, cut, ready }: ToolProps) {
  const [idea, setIdea] = useState('')
  const [words, setWords] = useState('')
  const picked = POSE_IDEAS.find(({ label }) => label === idea)
  const text = [picked?.words, words.trim()].filter(Boolean).join(', ')
  const apply = () => void runEdit(photo, [t('姿势'), picked && t(picked.label), words.trim().slice(0, 40)].filter(Boolean).join(' · '), async (url) => {
    const { correctPose } = await import('@/services/editPhoto')
    return { kind: 'pose', blob: await correctPose(config, url, text), moved: true }
  })
  return (
    <Panel title={t('修正姿势')} hint={t('人物由模型重新绘制。请检查脸和手；出错的地方可以用“修正局部”中的“还原”取回。')}
      action={<Apply label={t('修正姿势')} ai reason={!ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : cut === null ? t('照片里没有找到人物') : text ? undefined : t('请选择或描述要改变什么。')} onClick={apply} />}>
      <Chips label={t('修正姿势')} options={POSE_IDEAS.map(({ label }) => ({ id: label, label }))} value={[idea]} onPick={(id) => setIdea(idea === id ? '' : id)} />
      <Field label={picked ? t('自己补充（可留空）') : t('要改变什么')} htmlFor="pose-words"><Textarea id="pose-words" rows={2} className="bg-background" value={words} placeholder={t('例如：左手放在口袋里')} onChange={(event) => setWords(event.target.value)} /></Field>
    </Panel>
  )
}
