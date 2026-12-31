import { CheckIcon, LoaderCircleIcon, PlusIcon, RotateCwIcon, SparklesIcon, Trash2Icon, ZoomInIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { OpenZoom } from '@/components/common/useImageZoom'
import type { JobState } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { FIRST_PROPOSALS, MORE_PROPOSALS, type Proposal, type SourcePhoto } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'

export interface ProposalCardProps {
  photo: SourcePhoto
  /** The proposals have the shape of the picture instead of an upright one. */
  wide?: boolean
  title: string
  /** Unfinished jobs of this picture. */
  pending: JobState[]
  canGenerate: boolean
  /** The description is being written; it belongs in the next proposals. */
  describing?: boolean
  /** Description fields under the picture. */
  children: ReactNode
  addedLabel: string
  addLabel: (count: number) => string
  onPropose: (count: number) => void
  onAdd: (chosen: Proposal[]) => void
  /** A second thing to do with the selection; proposals that were added already can still be selected for it. */
  extra?: { label: (count: number) => string; done: (proposal: Proposal) => boolean; /** Why it cannot be used yet. */ missing?: string; onClick: (chosen: Proposal[]) => void }
  onRemove: () => void
  onZoom: OpenZoom
}

/** One uploaded picture next to its proposals. */
export function ProposalCard({ photo, wide, title, pending, canGenerate, describing, children, addedLabel, addLabel, onPropose, onAdd, extra, onRemove, onZoom }: ProposalCardProps) {
  const [selected, setSelected] = useState<string[]>([])
  const { proposals } = photo
  const tile = wide ? 'aspect-4/3' : 'aspect-3/4'
  const chosen = proposals.filter((proposal) => selected.includes(proposal.id) && !proposal.added)
  const forExtra = extra ? proposals.filter((proposal) => selected.includes(proposal.id) && !extra.done(proposal)) : []
  // The source comes first, so the arrows compare it with every proposal.
  const zoom = (url: string) => onZoom(url, [photo.url, ...proposals.map((proposal) => proposal.url)])

  const unsaved = proposals.filter((proposal) => !proposal.added).length
  const remove = () => {
    if (!unsaved || window.confirm(t('移除照片会同时删除 {n} 张尚未保存的候选，此操作无法撤销。', { n: unsaved }))) onRemove()
  }

  return (
    <div className="grid min-w-0 gap-3 rounded-2xl bg-background p-3 @xl/section:grid-cols-[200px_minmax(0,1fr)]">
      <div className="flex min-w-0 gap-3 @xl/section:flex-col">
        <button type="button" aria-label={t('放大：{name}', { name: title })} onClick={() => zoom(photo.url)} className="w-28 shrink-0 cursor-zoom-in self-start overflow-hidden rounded-xl bg-muted @xl/section:w-full">
          <img src={photo.url} alt={t('原照片：{name}', { name: title })} className="max-h-64 w-full object-contain" />
        </button>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="truncate text-sm font-medium" title={title}>{title}</div>
          {children}
          {proposals.length + pending.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {MORE_PROPOSALS.map((n) => <Button key={n} size="sm" variant="outline" disabled={!canGenerate || describing} onClick={() => onPropose(n)}><PlusIcon />{t('再生成 {n} 张', { n })}</Button>)}
            </div>
          ) : (
            <Button size="sm" disabled={!canGenerate || describing} onClick={() => onPropose(FIRST_PROPOSALS)}><SparklesIcon />{t('生成 {n} 张候选', { n: FIRST_PROPOSALS })}</Button>
          )}
          <Button size="sm" variant="ghost" disabled={pending.length > 0 || describing} onClick={remove}><Trash2Icon />{t('移除照片')}</Button>
        </div>
      </div>

      <div className="min-w-0 space-y-3">
        {proposals.length + pending.length > 0 ? (
          <div className={cn('grid gap-2', wide ? 'grid-cols-2 @3xl/section:grid-cols-3' : 'grid-cols-3')}>
            {proposals.map((proposal, i) => {
              const isSelected = proposal.added || selected.includes(proposal.id)
              return (
                <div key={proposal.id} className={cn('relative overflow-hidden rounded-xl ring-2 transition', wide ? 'bg-muted' : 'bg-white', selected.includes(proposal.id) ? 'ring-primary' : proposal.added ? 'ring-emerald-600' : 'ring-border')}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={t('选择候选 {n}', { n: i + 1 })}
                    disabled={proposal.added && (!extra || extra.done(proposal))}
                    onClick={() => setSelected((ids) => (ids.includes(proposal.id) ? ids.filter((id) => id !== proposal.id) : [...ids, proposal.id]))}
                    className={cn('block w-full', tile)}
                  >
                    <img src={proposal.url} alt={t('候选 {n}', { n: i + 1 })} className="h-full w-full object-contain" />
                  </button>
                  {isSelected && <span className={cn('pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full p-1 text-[10px] font-semibold', proposal.added ? 'bg-emerald-600 text-white' : 'bg-primary text-primary-foreground')}><CheckIcon className="size-3" />{proposal.added && <span className="pr-1">{addedLabel}</span>}</span>}
                  <button type="button" aria-label={t('放大候选 {n}', { n: i + 1 })} onClick={() => zoom(proposal.url)} className="absolute right-1.5 bottom-1.5 rounded-full bg-black/65 p-1.5 text-white hover:bg-black"><ZoomInIcon className="size-3" /></button>
                </div>
              )
            })}
            {pending.map((state, i) => (
              <div key={`pending-${i}`} className={cn('flex flex-col items-center justify-center gap-1.5 rounded-xl bg-muted text-xs text-muted-foreground', tile)}>
                {state === 'active' && <LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" />}
                {state === 'active' ? t('生成中…') : state === 'failed' ? t('失败') : t('排队中')}
              </div>
            ))}
          </div>
        ) : (
          <p className="flex min-h-32 items-center justify-center rounded-xl bg-muted px-4 text-center text-sm text-muted-foreground">{t('还没有候选。生成后在这里对照照片挑选。')}</p>
        )}
        {proposals.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={!chosen.length} onClick={() => { onAdd(chosen); setSelected([]) }}>
              <CheckIcon />{chosen.length ? addLabel(chosen.length) : t('选出最接近照片的候选')}
            </Button>
            {extra && <Button variant="outline" disabled={!forExtra.length || !canGenerate || Boolean(extra.missing)} onClick={() => { extra.onClick(forExtra); setSelected([]) }}><RotateCwIcon />{extra.label(forExtra.length)}</Button>}
            {extra?.missing && forExtra.length > 0 && <p className="w-full text-xs text-amber-700 dark:text-amber-400">{extra.missing}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
