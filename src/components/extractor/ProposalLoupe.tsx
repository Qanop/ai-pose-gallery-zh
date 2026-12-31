import { ArrowLeftIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, Maximize2Icon } from 'lucide-react'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { type ExtractItem, usable } from './extraction'

interface Props {
  item: ExtractItem
  /** Which proposal. */
  at: number
  paper: boolean
  ids: string[]
  onToggle: (id: string) => void
  /** Empty goes back to all of them. */
  onShow: (id: string) => void
  onZoom: OpenZoom
}

const NAME = 'absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white'

/** One proposal large next to its photo, to see whether they match. */
export function ProposalLoupe({ item, at, paper, ids, onToggle, onShow, onZoom }: Props) {
  const { photo, title, wide, addedLabel } = item, { proposals } = photo, proposal = proposals[at]
  const on = ids.includes(proposal.id), free = usable(item, proposal)
  const name = t('候选 {n}', { n: at + 1 })
  const go = (by: number) => onShow(proposals[(at + by + proposals.length) % proposals.length].id)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" className="min-h-10 bg-background" title={`${t('全部候选')} (Esc)`} onClick={() => onShow('')}><ArrowLeftIcon />{t('全部候选')}</Button>
        <p className="min-w-0 flex-1 truncate pl-1 text-sm font-medium">{title}</p>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{at + 1} / {proposals.length}</span>
      </div>
      <div className="relative h-[42dvh] min-h-0 @3xl:h-auto @3xl:flex-1">
        <div className={cn('absolute inset-0 grid gap-2', wide ? 'grid-rows-2' : 'grid-cols-2')}>
          <figure className="relative min-h-0 min-w-0 overflow-hidden rounded-xl bg-black/40"><img src={photo.url} alt={t('原照片：{name}', { name: title })} className="h-full w-full object-contain" /><figcaption className={NAME}>{t('照片')}</figcaption></figure>
          <figure className={cn('relative min-h-0 min-w-0 overflow-hidden rounded-xl', paper ? 'bg-white' : 'bg-black/40', on && 'ring-4 ring-primary ring-inset')}><img src={proposal.url} alt={name} className="h-full w-full object-contain" /><figcaption className={NAME}>{proposal.added ? addedLabel : name}</figcaption></figure>
        </div>
        {proposals.length > 1 && [-1, 1].map((by) => (
          <button key={by} type="button" aria-label={by < 0 ? t('上一张图片') : t('下一张图片')} onClick={() => go(by)} className={cn('absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white outline-none hover:bg-black/85 focus-visible:ring-3 focus-visible:ring-ring', by < 0 ? 'left-1' : 'right-1')}>{by < 0 ? <ChevronLeftIcon /> : <ChevronRightIcon />}</button>
        ))}
      </div>
      <div className="mx-auto flex max-w-full items-center justify-center gap-0.5 rounded-[1.625rem] bg-(--panel) p-1.5">
        <Button variant="ghost" className={cn('min-h-10 rounded-full px-4', on && 'bg-primary/18 text-primary hover:bg-primary/25 hover:text-primary')} aria-pressed={on} disabled={!free} onClick={() => onToggle(proposal.id)}><CheckIcon />{!free ? addedLabel : on ? t('已选中') : t('选择这张')}</Button>
        <Button variant="ghost" size="icon" className="size-10 rounded-full" aria-label={t('全屏')} title={t('全屏')} onClick={() => onZoom(proposal.url, [photo.url, ...proposals.map(({ url }) => url)])}><Maximize2Icon /></Button>
      </div>
      <div role="group" aria-label={t('全部候选')} className="scroll-quiet flex min-w-0 gap-1.5 overflow-x-auto p-1 @3xl:justify-center-safe">
        {proposals.map(({ id, url }, i) => (
          <button key={id} type="button" aria-label={t('候选 {n}', { n: i + 1 })} aria-current={i === at} onClick={() => onShow(id)} className={cn('relative h-16 shrink-0 overflow-hidden rounded-lg transition outline-none focus-visible:ring-3 focus-visible:ring-ring', wide ? 'w-20' : 'w-12', paper ? 'bg-white' : 'bg-background', i === at ? 'ring-2 ring-primary' : 'opacity-55 hover:opacity-100')}>
            <img src={url} alt="" className="h-full w-full object-cover object-top" />
            {ids.includes(id) && <span className="absolute right-0.5 bottom-0.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon className="size-3.5" strokeWidth={3} /></span>}
          </button>
        ))}
      </div>
    </div>
  )
}
