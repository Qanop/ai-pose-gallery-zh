import { CheckIcon, LoaderCircleIcon } from 'lucide-react'
import type { OpenZoom } from '@/components/common/useImageZoom'
import type { JobState } from '@/components/photoshoot/useQueue'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { type ExtractItem, usable } from './extraction'
import { ZoomButton } from './ZoomButton'

const stateText = (state: JobState) => (state === 'active' ? t('生成中…') : state === 'failed' ? t('失败') : t('排队中'))

interface Props {
  item: ExtractItem
  /** Drawings on white. */
  paper: boolean
  /** Width of a picture in rem. */
  size: number
  ids: string[]
  onToggle: (id: string) => void
  /** Shows a proposal large next to the photo. */
  onOpen: (id: string) => void
  onZoom: OpenZoom
}

/** The photo and everything made from it at the same size, to compare them. */
export function ProposalBoard({ item, paper, size, ids, onToggle, onOpen, onZoom }: Props) {
  const { photo, title, wide, pending, addedLabel } = item
  const { proposals } = photo
  const tile = cn('relative w-full min-w-0 overflow-hidden rounded-xl', wide ? 'aspect-4/3' : 'aspect-3/4')
  return (
    <div className="scroll-quiet grid min-h-0 flex-1 auto-rows-max content-start gap-2 @3xl:overflow-y-auto @3xl:pr-1" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${size * (wide ? 1.6 : 1)}rem, ${wide ? 100 : 45}%), 1fr))` }}>
      <figure className={cn(tile, 'bg-black/40')}>
        <img src={photo.url} alt={t('原照片：{name}', { name: title })} className="h-full w-full object-contain" />
        <figcaption className="absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">{t('照片')}</figcaption>
        <ZoomButton name={title} onClick={() => onZoom(photo.url)} />
      </figure>
      {proposals.map((proposal, i) => {
        const on = ids.includes(proposal.id)
        return (
          <div key={proposal.id} className={cn(tile, paper ? 'bg-white' : 'bg-black/40')}>
            <button type="button" aria-pressed={on || Boolean(proposal.added)} aria-label={t('选择候选 {n}', { n: i + 1 })} disabled={!usable(item, proposal)} onClick={() => onToggle(proposal.id)} className="group block h-full w-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring">
              <img src={proposal.url} alt={t('候选 {n}', { n: i + 1 })} className="h-full w-full object-contain" />
              <span className={cn('absolute inset-0 rounded-xl ring-inset transition', on ? 'ring-4 ring-(--pick)' : 'ring-2 ring-transparent group-enabled:group-hover:ring-foreground/40')} />
            </button>
            {(on || proposal.added) && <span className={cn('pointer-events-none absolute top-2 left-2 flex h-7 items-center gap-1 rounded-full px-1.5 text-xs font-medium', on ? 'bg-(--pick) text-(--pick-foreground)' : 'bg-emerald-600 text-white')}><CheckIcon className="size-4" strokeWidth={3} />{!on && <span className="pr-1">{addedLabel}</span>}</span>}
            <ZoomButton name={t('候选 {n}', { n: i + 1 })} onClick={() => onOpen(proposal.id)} />
          </div>
        )
      })}
      {pending.map((state, i) => (
        <div key={`pending-${i}`} className={cn(tile, 'bg-background', state === 'active' && 'ring-2 ring-primary ring-inset', state === 'failed' && 'ring-2 ring-destructive ring-inset')}>
          <img src={photo.url} alt="" className={cn('h-full w-full object-contain opacity-20 grayscale', state === 'active' && 'animate-pulse motion-reduce:animate-none')} />
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-sm font-medium">
            {state === 'active' && <LoaderCircleIcon className="size-7 animate-spin text-primary motion-reduce:animate-none" />}
            <span className="rounded-full bg-black/70 px-3 py-1 text-xs text-white">{stateText(state)}</span>
          </div>
        </div>
      ))}
      {!proposals.length && !pending.length && <p className={cn(tile, 'flex items-center justify-center border border-dashed border-white/20 px-6 text-center text-sm text-pretty text-muted-foreground')}>{t('还没有候选。生成后在这里对照照片挑选。')}</p>}
    </div>
  )
}
