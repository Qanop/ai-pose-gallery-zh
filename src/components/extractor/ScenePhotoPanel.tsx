import { SparklesIcon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { PhotoDrop } from './PhotoDrop'
import { ProposalCard } from './ProposalCard'
import { type SceneExtraction, useSceneExtraction } from './sceneExtraction'

/** Adding backgrounds on the page of the background library: every photo as a card. */
export function ScenePhotoPanel({ onZoom, ...props }: SceneExtraction & { onZoom: OpenZoom }) {
  const { title, text, dropLabel, loaded, read, items, all, options } = useSceneExtraction(props)
  return (
    <Section title={title} desc={text} className="@lg/section:grid-cols-1" actions={all && <Button size="sm" disabled={!props.canGenerate} onClick={all.start}><SparklesIcon />{t('全部生成（{n} 次请求）', { n: all.requests })}</Button>}>
      {options}
      <PhotoDrop label={dropLabel} disabled={!loaded} {...read} />
      {items.map((item) => <ProposalCard key={item.photo.id} {...item} canGenerate={props.canGenerate} onZoom={onZoom} />)}
    </Section>
  )
}
