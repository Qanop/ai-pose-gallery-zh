import { CheckIcon, ColumnsIcon, DownloadIcon, LoaderCircleIcon, SquareCheckIcon, StarIcon, Trash2Icon, WandSparklesIcon } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { ImageViewer } from '@/components/common/ImageViewer'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { characterName, costumeName, getLang, poseName, t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { earlierShot, markSeen, type PoseSet, type Shot, toggleFavorite } from '@/lib/photoshoot'
import { poseImagePath, poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { deleteShots, downloadShots, updatePhotoshoot, useShotImage } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { FixShotDialog } from './FixShotDialog'
import { type JobState, useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  set: PoseSet
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
  /** Goes up when a burst was started, to bring its loading tiles into view. */
  follow: number
}

const lookName = ({ look }: Shot) => look && (look.kind === 'costume' ? costumeName({ id: look.id, 服装名称: look.name }) : characterName({ id: look.id, 姓名: look.name }))

function shotTime({ createdAt }: Shot): string {
  const date = new Date(createdAt)
  const today = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(getLang(), { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: '2-digit', minute: '2-digit' })
}

/** Scrolls only when the tile is not fully visible already. */
function showTile(root: HTMLElement | null, poseId?: string) {
  const tile = root?.querySelector<HTMLElement>(poseId ? `[data-pending="${CSS.escape(poseId)}"]` : '[data-pending]')
  if (!tile) return
  const { top, bottom } = tile.getBoundingClientRect()
  if (top >= 64 && bottom <= window.innerHeight - 80) return
  tile.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

export function ShotGallery({ set, shots, canShoot, start, follow }: Props) {
  const { statesOf } = useQueue()
  const [fixing, setFixing] = useState<Shot | null>(null)
  const [viewingId, setViewingId] = useState('')
  const [fixed, setFixed] = useState({ poseId: '', count: 0 })
  const [filter, setFilter] = useState(false)
  const [packing, setPacking] = useState(false)
  /** Shots chosen for deletion; null while not selecting. Another group starts without a selection. */
  const [selection, setSelection] = useState<{ setId: string; ids: string[] } | null>(null)
  const picked = selection?.setId === set.id ? selection.ids : null
  const setPicked = (ids: string[] | null) => setSelection(ids && { setId: set.id, ids })
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (follow) showTile(root.current) }, [follow])
  useEffect(() => { if (fixed.count) showTile(root.current, fixed.poseId) }, [fixed])
  const fixingPose = set.poses.find((pose) => pose.id === fixing?.poseId)
  const queued = set.poses.map((pose) => ({ pose, states: statesOf((target) => target.kind === 'shot' && target.setId === set.id && target.poseId === pose.id) }))
  if (!shots.length && !queued.some(({ states }) => states.length)) return null

  // Same order as the pose group, new images last; shots of removed poses go to the end.
  const favorites = shots.filter((shot) => shot.favorite).length
  const onlyFavorites = filter && favorites > 0
  const byTime = shots.filter((shot) => !onlyFavorites || shot.favorite).sort((a, b) => a.createdAt - b.createdAt)
  const groups = queued.map(({ pose, states }) => ({ pose, states, shots: byTime.filter((shot) => shot.poseId === pose.id) }))
  const orphans = byTime.filter((shot) => !set.poses.some((pose) => pose.id === shot.poseId))
  const sorted = [...groups.flatMap((group) => group.shots), ...orphans]
  const nameOf = (shot: Shot) => { const pose = set.poses.find((item) => item.id === shot.poseId); return pose ? poseName(pose) : shot.poseName }
  const fixOf = (shot: Shot) => (canShoot && set.poses.some((pose) => pose.id === shot.poseId) ? () => setFixing(shot) : undefined)
  const card = (shot: Shot) => <ShotCard key={shot.id} shot={shot} name={nameOf(shot)} onZoom={() => view(shot.id)} onFix={fixOf(shot)} picked={picked?.includes(shot.id)} onPick={() => picked && setPicked(picked.includes(shot.id) ? picked.filter((id) => id !== shot.id) : [...picked, shot.id])} />
  const viewing = sorted.findIndex((shot) => shot.id === viewingId)
  const view = (id: string) => {
    setViewingId(id)
    void updatePhotoshoot((state) => markSeen(state, set.id, [id]))
  }
  const download = async () => {
    setPacking(true)
    try {
      await downloadShots(sorted.map((shot) => ({ shot, name: nameOf(shot) })), set.name)
    } catch {
      toast.error(t('打包下载失败，请重试'))
    } finally {
      setPacking(false)
    }
  }
  // Only what is on screen counts: a shot hidden by the favorites filter is never deleted.
  const chosen = picked ? sorted.filter((shot) => picked.includes(shot.id)) : []
  const allChosen = chosen.length === sorted.length
  const deleteChosen = async () => {
    const n = chosen.length
    const starred = chosen.filter((shot) => shot.favorite).length
    if (!window.confirm(starred ? t('删除选中的 {n} 张成片（其中 {m} 张已收藏）？此操作无法撤销。', { n, m: starred }) : t('删除选中的 {n} 张成片？此操作无法撤销。', { n }))) return
    if (!await deleteShots(chosen.map((shot) => shot.id))) return
    setPicked(null)
    toast.success(t('已删除 {n} 张成片', { n }))
  }
  const step = (by: number) => view(sorted[(viewing + by + sorted.length) % sorted.length].id)

  return (
    <div ref={root} className="min-w-0">
      <Section title={t('写真成片（{n}）', { n: shots.length })} className="grid-cols-2 @lg/section:grid-cols-3 @3xl/section:grid-cols-4" actions={shots.length > 0 && (
        <>
          {favorites > 0 && (
            <div role="group" aria-label={t('筛选成片')} className="inline-flex rounded-lg bg-background p-0.5">
              {[false, true].map((on) => (
                <button key={String(on)} type="button" aria-pressed={onlyFavorites === on} onClick={() => setFilter(on)} className={cn('min-h-9 rounded-md px-3 text-xs font-medium transition', onlyFavorites === on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  {on ? t('收藏（{n}）', { n: favorites }) : t('全部（{n}）', { n: shots.length })}
                </button>
              ))}
            </div>
          )}
          {!picked && <Button variant="outline" onClick={() => setPicked([])}><SquareCheckIcon />{t('选择')}</Button>}
          <Button variant="outline" disabled={packing} onClick={() => void download()}>
            {packing ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <DownloadIcon />}
            {packing ? t('正在打包…') : onlyFavorites ? t('下载收藏（{n}）', { n: favorites }) : t('全部下载（{n}）', { n: shots.length })}
          </Button>
        </>
      )}>
        {picked && sorted.length > 0 && (
          <div role="toolbar" aria-label={t('批量删除成片')} className="sticky top-16 z-20 col-span-full flex flex-wrap items-center gap-2 rounded-2xl bg-background p-2 shadow-md ring-1 ring-border">
            <span role="status" className="grow pl-2 text-sm font-medium whitespace-nowrap tabular-nums">{chosen.length ? t('已选 {n} 张', { n: chosen.length }) : t('点选要删除的成片')}</span>
            <Button autoFocus variant="outline" className="min-h-11" onClick={() => setPicked(allChosen ? [] : sorted.map((shot) => shot.id))}>{allChosen ? t('取消全选') : t('全选（{n}）', { n: sorted.length })}</Button>
            <Button variant="destructive" className="min-h-11" disabled={!chosen.length} onClick={() => void deleteChosen()}><Trash2Icon />{t('删除')}</Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setPicked(null)}>{t('取消')}</Button>
          </div>
        )}
        {groups.map(({ pose, states, shots: taken }) => (
          <Fragment key={pose.id}>
            {taken.map(card)}
            {states.map((state, i) => <PendingShot key={`${pose.id}-${taken.length + i}`} pose={pose} state={state} />)}
          </Fragment>
        ))}
        {orphans.map(card)}
        {viewing >= 0 && !fixing && (
          <ShotViewer
            shot={sorted[viewing]}
            pose={set.poses.find((pose) => pose.id === sorted[viewing].poseId)}
            earlier={earlierShot(shots, sorted[viewing])}
            title={`${nameOf(sorted[viewing])} (${viewing + 1}/${sorted.length})`}
            onStep={sorted.length > 1 ? step : undefined}
            onFix={fixOf(sorted[viewing])}
            onClose={() => setViewingId('')}
          />
        )}
        {fixing && fixingPose && (
          <FixShotDialog
            key={fixing.id}
            shot={fixing}
            set={set}
            pose={fixingPose}
            start={async (kind, build) => {
              await start(kind, build)
              setFixed((last) => ({ poseId: fixingPose.id, count: last.count + 1 }))
            }}
            onClose={(started) => {
              setFixing(null)
              // Back to the gallery, where the new image is loading; without a new image, back to the preview.
              if (started) setViewingId('')
            }}
          />
        )}
      </Section>
    </div>
  )
}

/** Place of an image that is still waiting or being made, with the pose it will show. */
function PendingShot({ pose, state }: { pose: PoseItem; state: JobState }) {
  const { generationProgress } = useStudio()
  const active = state === 'active'
  const percent = active ? generationProgress?.percent : undefined
  const status = active ? (percent === undefined ? t('生成中…') : t('当前步骤 {n}%', { n: percent })) : state === 'failed' ? t('失败') : t('排队中')
  return (
    <div data-pending={pose.id} className={cn('min-w-0 rounded-2xl bg-background p-2 ring-2', active ? 'ring-primary' : state === 'failed' ? 'ring-destructive' : 'ring-border')}>
      <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-muted">
        <img src={referenceImageUrl(poseThumbPath(pose))} alt="" className={cn('h-full w-full object-contain opacity-25', active && 'animate-pulse motion-reduce:animate-none')} />
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-medium">
          {active && <LoaderCircleIcon className="size-7 animate-spin motion-reduce:animate-none" />}
          <span className="rounded-full bg-background/90 px-3 py-1 text-xs">{status}</span>
        </div>
      </div>
      <div className="mt-2 truncate text-xs font-medium" title={poseName(pose)}>{poseName(pose)}</div>
    </div>
  )
}

/** While selecting (`picked` is set), a click on the image chooses it and the other buttons are away. */
function ShotCard({ shot, name, onZoom, onFix, picked, onPick }: { shot: Shot; name: string; onZoom: () => void; onFix?: () => void; picked?: boolean; onPick: () => void }) {
  const { url, extension } = useShotImage(shot.id)
  const look = lookName(shot)
  const selecting = picked !== undefined
  return (
    <div className={cn('relative min-w-0 rounded-2xl bg-background p-2', selecting ? picked && 'ring-3 ring-emerald-600' : shot.isNew && 'ring-2 ring-emerald-600')}>
      {shot.isNew && <span className="pointer-events-none absolute top-3.5 left-3.5 z-10 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">{t('新成片')}</span>}
      <button type="button" disabled={!url && !selecting} aria-label={selecting ? t('选择成片：{name}', { name }) : t('放大：{name}', { name })} aria-pressed={picked} onClick={selecting ? onPick : onZoom} className={cn('block aspect-3/4 w-full overflow-hidden rounded-xl bg-muted', !selecting && 'cursor-zoom-in')}>
        {url ? <img src={url} alt={name} className="h-full w-full object-contain" /> : <Skeleton className="h-full rounded-xl" />}
      </button>
      {selecting ? (
        <span aria-hidden className={cn('pointer-events-none absolute top-3 right-3 flex size-9 items-center justify-center rounded-full border-2 border-white shadow', picked ? 'bg-emerald-600 text-white' : 'bg-black/40')}>{picked && <CheckIcon className="size-5" />}</span>
      ) : (
        <button type="button" aria-label={t('收藏：{name}', { name })} aria-pressed={Boolean(shot.favorite)} onClick={() => void updatePhotoshoot((state) => toggleFavorite(state, shot.id))} className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">
          <StarIcon className={cn('size-4', shot.favorite && 'fill-amber-400 text-amber-400')} />
        </button>
      )}
      <div className="mt-2 truncate text-xs font-medium" title={name}>{selecting && shot.favorite && <StarIcon aria-label={t('收藏')} className="mr-1 inline size-3.5 fill-amber-400 text-amber-500" />}{name}</div>
      {look && <div className="mt-0.5 truncate text-xs text-muted-foreground" title={look}>{look}</div>}
      <time dateTime={new Date(shot.createdAt).toISOString()} className="mt-0.5 block text-xs text-muted-foreground tabular-nums">{[shot.place?.name, shotTime(shot)].filter(Boolean).join(' · ')}</time>
      {!selecting && (
        <div className="mt-1.5 flex gap-1">
          <Button variant="outline" className="flex-1" disabled={!onFix} onClick={onFix}><WandSparklesIcon />{t('修正')}</Button>
          <Button size="icon" variant="outline" asChild><a href={url || undefined} download={`photoshoot-${shot.id}.${extension}`} aria-label={t('下载')}><DownloadIcon /></a></Button>
          <Button size="icon" variant="ghost" aria-label={t('删除成片：{name}', { name })} onClick={() => { if (window.confirm(t('删除这张成片？此操作无法撤销。'))) void deleteShots([shot.id]) }}><Trash2Icon /></Button>
        </div>
      )}
    </div>
  )
}

/** Large view of one shot. Fix replaces it for a moment; closing Fix comes back here. */
function ShotViewer({ shot, pose, earlier, title, onStep, onFix, onClose }: { shot: Shot; /** Missing when it was taken out of the group. */ pose?: PoseItem; earlier?: Shot; title: string; onStep?: (by: number) => void; onFix?: () => void; onClose: () => void }) {
  const { url } = useShotImage(shot.id)
  const [comparing, setComparing] = useState(false)
  const both = comparing && earlier !== undefined
  return (
    <ImageViewer
      open
      imageUrl={url}
      title={title}
      subtitle={[lookName(shot), shot.place?.name, shotTime(shot)].filter(Boolean).join(' · ')}
      onOpenChange={(open) => !open && onClose()}
      onPrevious={onStep && (() => onStep(-1))}
      onNext={onStep && (() => onStep(1))}
      side={pose && (
        <figure className="overflow-hidden rounded-xl bg-white shadow ring-1 ring-border">
          <img src={referenceImageUrl(poseImagePath(pose))} alt={t('目标姿势')} className="aspect-3/4 w-full object-contain" />
          <figcaption className="hidden bg-muted px-2 py-1 text-center text-xs font-medium text-foreground sm:block">{t('目标姿势')}</figcaption>
        </figure>
      )}
      contentWidth={both ? 1840 : undefined}
      contentHeight={both ? 1300 : undefined}
      actions={(
        <>
          <Button variant="outline" className="min-h-11" aria-pressed={Boolean(shot.favorite)} onClick={() => void updatePhotoshoot((state) => toggleFavorite(state, shot.id))}><StarIcon className={cn(shot.favorite && 'fill-amber-400 text-amber-500')} />{t('收藏')}</Button>
          {earlier && <Button variant="outline" className="min-h-11" aria-pressed={both} onClick={() => setComparing(!comparing)}><ColumnsIcon />{both ? t('结束对比') : earlier.id === shot.fixOf ? t('与原图对比') : t('与上一张对比')}</Button>}
          <Button variant="outline" className="min-h-11" disabled={!onFix} onClick={onFix}><WandSparklesIcon />{t('修正')}</Button>
        </>
      )}
    >
      {both ? (
        <div className="grid h-full grid-cols-2 gap-10 pt-6">
          <ComparedShot shot={earlier} label={t('之前')} />
          <ComparedShot shot={shot} label={t('之后')} />
        </div>
      ) : undefined}
    </ImageViewer>
  )
}

function ComparedShot({ shot, label }: { shot: Shot; label: string }) {
  const { url } = useShotImage(shot.id)
  return (
    <figure className="flex min-h-0 flex-col gap-4">
      <figcaption className="shrink-0 text-center text-5xl font-semibold">{label} · {shotTime(shot)}</figcaption>
      {url && <img src={url} alt={label} draggable={false} className="min-h-0 w-full flex-1 object-contain" />}
    </figure>
  )
}
