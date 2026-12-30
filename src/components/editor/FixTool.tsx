import { EraserIcon, HistoryIcon, PencilIcon, WrenchIcon } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Field } from '@/components/common/FormSection'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { type FixKind, REPAIR_IDEAS } from '@/lib/editPrompts'
import { editFile, personOf, runEdit, withFile } from '@/store/editorStore'
import { Apply, BrushBar, Chips, Panel, Tabs } from './parts'
import type { ToolProps } from './tool'

const KINDS = [
  { id: 'remove', label: '移除', icon: EraserIcon },
  { id: 'change', label: '更改', icon: PencilIcon },
  { id: 'repair', label: '修复', icon: WrenchIcon },
  { id: 'back', label: '还原', icon: HistoryIcon },
] as const

const TEXT: Record<FixKind, { hint: string; label: string; placeholder: string }> = {
  remove: { hint: '涂抹要去掉的东西，例如线缆、灯架、路人或标志。', label: '后面应该是什么（可留空）', placeholder: '例如：木地板继续延伸' },
  change: { hint: '涂抹一处，再写它应该变成什么。', label: '变成什么', placeholder: '例如：黑色皮靴' },
  repair: { hint: '涂抹手、假发边缘、褶皱等出错的地方。', label: '应该是什么样（可留空）', placeholder: '例如：右手自然张开' },
  back: { hint: '涂抹的地方恢复成最初的照片，不使用模型。', label: '', placeholder: '' },
}

/** Corrections of a part: the brush says where, the words say what. */
export function FixTool({ config, photo, step, cut, ready, pad, brush, setBrush, setMode }: ToolProps) {
  const [kind, setKind] = useState<FixKind>('remove')
  const [words, setWords] = useState('')
  const [keep, setKeep] = useState(true)
  useSyncExternalStore(pad.subscribe, pad.snapshot)
  useEffect(() => { setMode('brush'); return () => setMode('move') }, [setMode])
  const brushed = !pad.empty
  const first = photo.steps[0], sameSize = first.width === step.width && first.height === step.height
  const name = t(KINDS.find(({ id }) => id === kind)!.label)
  const reason = kind === 'back' ? (!brushed ? t('请先在照片上涂抹。') : !sameSize || step.id === first.id ? t('这一步与原照片没有可还原的区别。') : undefined)
    : !ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : !brushed && !words.trim() ? (kind === 'change' ? t('请写下要改变什么。') : t('请先在照片上涂抹。')) : kind === 'change' && !words.trim() ? t('请写下要改变什么。') : undefined
  const apply = () => {
    const mask = pad.read(), idea = REPAIR_IDEAS.find((item) => item.words === words), text = words.trim()
    void runEdit(photo, [name, idea ? t(idea.label) : text.slice(0, 40)].filter(Boolean).join(' · '), async (url, from) => {
      const service = await import('@/services/editPhoto')
      if (kind === 'back') return { kind: 'fix', blob: await withFile(editFile.image(first.id), (original) => service.bringBack(url, original, mask!)), moved: from.cut !== first.cut }
      const person = !mask && keep ? await personOf(config, from) : null
      return { kind: 'fix', blob: await service.fixPhoto(config, url, kind, text, mask, person), rebuilt: kind !== 'repair', moved: !mask && !person }
    })
    pad.finish()
  }
  return (
    <Panel title={t('修正局部')} hint={t('只有涂抹的地方会改变，其余像素保持原样。局部会放大处理，所以手和脸也清晰。')} action={<Apply label={brushed || kind === 'back' ? t('{name}涂抹的地方', { name }) : kind === 'remove' ? t('从照片中移除') : t('{name}整张照片', { name })} ai={kind !== 'back'} reason={reason} onClick={apply} />}>
      <Tabs label={t('修正局部')} options={KINDS} value={kind} onPick={(next) => { setKind(next); setWords('') }} />
      <p className="text-sm text-muted-foreground">{t(TEXT[kind].hint)}</p>
      <BrushBar pad={pad} brush={brush} setBrush={setBrush} cut={cut} />
      {kind === 'repair' && <Chips label={t('常见修复')} options={REPAIR_IDEAS.map(({ label, words: id }) => ({ id, label }))} value={[words]} onPick={(id) => setWords(words === id ? '' : id)} />}
      {kind !== 'back' && (
        <Field label={kind === 'remove' && !brushed ? t('或写下要移除什么') : t(TEXT[kind].label)} htmlFor="fix-words" hint={!brushed && kind !== 'remove' ? t('不涂抹时会修改整张照片。') : undefined}>
          <Textarea id="fix-words" rows={2} className="bg-background" value={words} placeholder={kind === 'remove' && !brushed ? t('例如：左边的灯架') : t(TEXT[kind].placeholder)} onChange={(event) => setWords(event.target.value)} />
        </Field>
      )}
      {kind !== 'back' && !brushed && cut && <label className="flex min-h-9 items-center justify-between gap-3 text-sm">{t('人物保持原样')}<Switch checked={keep} onCheckedChange={setKeep} /></label>}
    </Panel>
  )
}
