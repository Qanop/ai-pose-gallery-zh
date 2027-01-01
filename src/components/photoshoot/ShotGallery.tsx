import { CheckIcon, DownloadIcon, LoaderCircleIcon, PersonStandingIcon, PlusIcon, ScanLineIcon, SparklesIcon, SquareCheckIcon, StarIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { SizeSlider } from '@/components/common/SizeSlider'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { useSheetSize } from '@/components/common/useSheetSize'
import { Button } from '@/components/ui/button'
import { poseName, t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { canRepair, earlierShot, markSeen, type PoseSet, type Shot, toggleFavorite } from '@/lib/photoshoot'
import { shownPose, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { deleteShots, downloadShots, newSet, updatePhotoshoot, useShotImage } from '@/store/photoshootStore'
import { repairShot, stopRepairs, useRepairs } from '@/store/repairStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { FixShotDialog } from './FixShotDialog'
import { ShotLoupe } from './ShotLoupe'
import { type JobState, useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  set: PoseSet | null
  /** The visible ones. */
  poses: PoseItem[]
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
  /** Goes up when a burst was started, to bring its loading tiles into view. */
  follow: number
  /** Only this pose is shown. */
  poseId: string | null
  onPose: (id: string | null) => void
  /** The shot that is shown large; empty for all of them. */
  viewingId: string
  onView: (id: string) => void
  onZoom: OpenZoom
}

const showTile = (root: HTMLElement | null, poseId?: string) =>
  root?.querySelector<HTMLElement>(poseId ? `[data-pending="${CSS.escape(poseId)}"]` : '[data-pending]')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

/** All shots of the group like on a contact sheet, with the poses that are still to come; or one of them large. */
export function ShotGallery({ set, poses, shots, canShoot, start, follow, poseId, onPose, viewingId, onView, onZoom }: Props) {
  const { statesOf } = useQueue()
  const [fixing, setFixing] = useState<Shot | null>(null)
  const [fixed, setFixed] = useState({ poseId: '', count: 0 })
  const [filter, setFilter] = useState(false)
  const [packing, setPacking] = useState(false)
  const sheet = useSheetSize('pose_atlas_sheet_size_v1', { min: 6, max: 18, usual: 10 })
  const { apiConfig } = useStudio()
  const repairable = useSpaceModel(apiConfig, 'swap')
  const repairs = useRepairs()
  /** Shots chosen for repair or deletion; null while not selecting. Another group starts without a selection. */
  const [selection, setSelection] = useState<{ setId: string; ids: string[] } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (follow) showTile(root.current) }, [follow])
  useEffect(() => { if (fixed.count) showTile(root.current, fixed.poseId) }, [fixed])
  if (!set) return <Empty title={t('先建一个选组')} text={t('一个选组就是一次拍摄：一组姿势，共用模特、服装、场景与布光。')}><Button className="min-h-12 rounded-xl px-5 font-semibold" onClick={() => void newSet()}><PlusIcon />{t('新建选组')}</Button></Empty>

  const picked = selection?.setId === set.id ? selection.ids : null
  const setPicked = (ids: string[] | null) => setSelection(ids && { setId: set.id, ids })
  const only = poses.find((pose) => pose.id === poseId)
  const favorites = shots.filter((shot) => shot.favorite).length
  const onlyFavorites = filter && favorites > 0
  // Same order as the pose group, new images last; shots of removed poses go to the end.
  const byTime = shots.filter((shot) => (!onlyFavorites || shot.favorite) && (!only || shot.poseId === only.id)).sort((a, b) => a.createdAt - b.createdAt)
  const groups = (only ? [only] : set.poses).map((pose) => ({ pose, number: poses.indexOf(pose) + 1, shots: byTime.filter((shot) => shot.poseId === pose.id), states: statesOf((target) => target.kind === 'shot' && target.setId === set.id && target.poseId === pose.id) }))
  const orphans = byTime.filter((shot) => !set.poses.some((pose) => pose.id === shot.poseId))
  const sorted = [...groups.flatMap((group) => group.shots), ...orphans]
  const poseOf = (shot: Shot) => set.poses.find((pose) => pose.id === shot.poseId)
  const nameOf = (shot: Shot) => { const pose = poseOf(shot); return pose ? poseName(pose) : shot.poseName }
  const fixOf = (shot: Shot) => (canShoot && poseOf(shot) ? () => setFixing(shot) : undefined)
  const view = (id: string) => {
    onView(id)
    if (id) void updatePhotoshoot((state) => markSeen(state, set.id, [id]))
  }
  const card = (shot: Shot) => <ShotTile key={shot.id} shot={shot} repair={repairs.ids[0] === shot.id ? 'active' : repairs.ids.includes(shot.id) ? 'queued' : undefined} name={nameOf(shot)} onOpen={() => view(shot.id)} picked={picked?.includes(shot.id)} onPick={() => picked && setPicked(picked.includes(shot.id) ? picked.filter((id) => id !== shot.id) : [...picked, shot.id])} />
  const viewing = sorted.findIndex((shot) => shot.id === viewingId)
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
  // Only what is on screen counts: a shot hidden by a filter is never deleted.
  const chosen = picked ? sorted.filter((shot) => picked.includes(shot.id)) : []
  const allChosen = chosen.length === sorted.length
  const dull = chosen.filter((shot) => canRepair(shots, shot) && !repairs.ids.includes(shot.id))
  const repairChosen = () => {
    for (const shot of dull) void repairShot(apiConfig, shot)
    setPicked(null)
  }
  const deleteChosen = async () => {
    const n = chosen.length
    const starred = chosen.filter((shot) => shot.favorite).length
    if (!window.confirm(starred ? t('删除选中的 {n} 张成片（其中 {m} 张已收藏）？此操作无法撤销。', { n, m: starred }) : t('删除选中的 {n} 张成片？此操作无法撤销。', { n }))) return
    if (!await deleteShots(chosen.map((shot) => shot.id))) return
    setPicked(null)
    toast.success(t('已删除 {n} 张成片', { n }))
  }
  const remove = async (shot: Shot) => {
    if (!window.confirm(t('删除这张成片？此操作无法撤销。'))) return
    const next = sorted[viewing + 1] ?? sorted[viewing - 1]
    if (await deleteShots([shot.id])) onView(next?.id ?? '')
  }
  const fixingPose = fixing && poseOf(fixing)
  const dialog = fixing && fixingPose && (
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
        // Back to the sheet, where the new image is loading; without a new image, back to the large one.
        if (started) onView('')
      }}
    />
  )

  if (viewing >= 0) {
    const shot = sorted[viewing]
    return (
      <>
        <ShotLoupe shot={shot} shots={sorted} at={viewing} name={nameOf(shot)} pose={poseOf(shot)} earlier={earlierShot(shots, shot)} idle={!fixing} onShow={view} onZoom={onZoom} onFix={fixOf(shot)} onPose={() => onPose(shot.poseId)} onDelete={() => void remove(shot)} />
        {dialog}
      </>
    )
  }
  const waiting = groups.some(({ states }) => states.length)
  return (
    <div ref={root} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {(shots.length > 0 || only) && (
        <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-1.5 pb-2.5">
          {picked ? (
            <div role="toolbar" aria-label={t('批量处理成片')} className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <span role="status" className="min-w-0 flex-1 pl-2 text-sm font-medium tabular-nums">{chosen.length ? t('已选 {n} 张', { n: chosen.length }) : t('点选要修复或删除的成片')}</span>
              <Button autoFocus variant="ghost" className="min-h-10 bg-background" onClick={() => setPicked(allChosen ? [] : sorted.map((shot) => shot.id))}>{allChosen ? t('取消全选') : t('全选（{n}）', { n: sorted.length })}</Button>
              <Button variant="ghost" className="min-h-10 bg-background" disabled={!repairable || !dull.length} title={!repairable ? t('需要 ComfyUI 与 FLUX.2 klein。') : chosen.length && !dull.length ? t('选中的都已经修复过') : t('整张照片重绘一遍，更大更清晰，人物与颜色不变。特效请在之后添加。')} onClick={repairChosen}><SparklesIcon />{dull.length ? t('修复细节（{n}）', { n: dull.length }) : t('修复细节')}</Button>
              <Button variant="destructive" className="min-h-10" disabled={!chosen.length} onClick={() => void deleteChosen()}><Trash2Icon />{t('删除')}</Button>
              <Button variant="ghost" className="min-h-10" onClick={() => setPicked(null)}>{t('取消')}</Button>
            </div>
          ) : (
            <>
              {only ? (
                <Button variant="ghost" className="min-h-10 max-w-72 min-w-0 rounded-full bg-primary/18 text-primary hover:bg-primary/25 hover:text-primary" title={t('全部姿势')} onClick={() => onPose(null)}><span className="truncate">{poseName(only)}</span><XIcon /></Button>
              ) : (
                <div role="group" aria-label={t('筛选成片')} className="flex gap-1 rounded-xl bg-background p-1">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" aria-pressed={onlyFavorites === on} disabled={on && !favorites} onClick={() => setFilter(on)} className={cn('min-h-8 rounded-lg px-3 text-[0.8125rem] font-medium tabular-nums transition outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40', onlyFavorites === on ? 'bg-white/16' : 'text-muted-foreground hover:text-foreground')}>
                      {on ? t('收藏（{n}）', { n: favorites }) : t('全部（{n}）', { n: shots.length })}
                    </button>
                  ))}
                </div>
              )}
              <SizeSlider {...sheet} className="ml-auto" />
              <Button variant="ghost" className="ml-auto min-h-10 @3xl:ml-0" disabled={!sorted.length} onClick={() => setPicked([])}><SquareCheckIcon />{t('选择')}</Button>
              <Button variant="ghost" size="icon" className="size-10" disabled={packing || !sorted.length} aria-label={onlyFavorites ? t('下载收藏（{n}）', { n: favorites }) : t('全部下载（{n}）', { n: sorted.length })} title={onlyFavorites ? t('下载收藏（{n}）', { n: favorites }) : t('全部下载（{n}）', { n: sorted.length })} onClick={() => void download()}>{packing ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <DownloadIcon />}</Button>
            </>
          )}
        </div>
      )}
      {repairs.ids.length > 0 && (
        <div className="mb-2.5 flex min-h-11 items-center gap-2.5 rounded-xl bg-background py-1 pr-1 pl-3.5 text-sm">
          <LoaderCircleIcon className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" />
          <span role="status" className="min-w-0 flex-1 tabular-nums">{t('正在修复细节：第 {n} / {total} 张', { n: repairs.done + 1, total: repairs.done + repairs.ids.length })}</span>
          <Button variant="ghost" className="min-h-9" onClick={stopRepairs}>{t('停止')}</Button>
        </div>
      )}
      {poses.length === 0 && !shots.length && !waiting ? (
        <Empty title={t('选几个姿势，就可以开拍')} text={t('从 1,400 多个姿势中挑选，或从自己喜欢的照片中提取。')}>
          <Button className="min-h-12 rounded-xl px-5 font-semibold" asChild><Link to="/poses"><PersonStandingIcon />{t('从姿势库添加')}</Link></Button>
          <Button variant="ghost" className="min-h-12 rounded-xl bg-background px-5" asChild><Link to="/extractor" search={{ tab: 'poses' }}><ScanLineIcon />{t('从照片提取')}</Link></Button>
        </Empty>
      ) : (
        <div data-sheet className="scroll-quiet grid min-h-0 flex-1 auto-rows-max content-start gap-2 @3xl:overflow-y-auto @3xl:pr-1" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${sheet.size}rem, 45%), 1fr))` }}>
          {groups.flatMap(({ pose, number, shots: taken, states }) => [
            ...taken.map(card),
            ...states.map((state, i) => <PendingTile key={`${pose.id}-${taken.length + i}`} pose={pose} state={state} />),
            ...(number > 0 && !onlyFavorites && !picked && !(taken.length + states.length) ? [<PlanTile key={`plan-${pose.id}`} pose={pose} number={number} onOpen={only ? undefined : () => onPose(pose.id)} />] : []),
          ])}
          {orphans.map(card)}
        </div>
      )}
      {dialog}
    </div>
  )
}

const Empty = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
    <p className="text-3xl font-semibold tracking-tight text-balance @5xl:text-4xl">{title}</p>
    <p className="mt-3 max-w-[48ch] text-pretty text-muted-foreground">{text}</p>
    <div className="mt-7 flex flex-wrap justify-center gap-2">{children}</div>
  </div>
)

const frame = 'relative block aspect-3/4 w-full min-w-0 overflow-hidden rounded-xl'

/** A pose without a shot yet: its place on the sheet. */
function PlanTile({ pose, number, onOpen }: { pose: PoseItem; number: number; onOpen?: () => void }) {
  const inside = (
    <>
      <img src={referenceImageUrl(shownPose(pose))} alt="" loading="lazy" className="h-full w-full object-contain opacity-25 mix-blend-luminosity invert transition group-hover:opacity-45" />
      <span className="absolute top-2 left-2.5 text-sm font-semibold text-white/70 tabular-nums">{number}</span>
      <span className="absolute inset-x-2.5 bottom-2 truncate text-xs text-white/70">{poseName(pose)}</span>
    </>
  )
  return onOpen
    ? <button type="button" aria-label={t('编辑姿势：{name}', { name: poseName(pose) })} onClick={onOpen} className={cn(frame, 'group border border-dashed border-white/20 text-left outline-none hover:border-white/45 focus-visible:ring-3 focus-visible:ring-ring')}>{inside}</button>
    : <div className={cn(frame, 'border border-dashed border-white/20')}>{inside}</div>
}

/** Place of an image that is still waiting or being made, with the pose it will show. */
function PendingTile({ pose, state }: { pose: PoseItem; state: JobState }) {
  const { generationProgress } = useStudio()
  const active = state === 'active'
  const percent = active ? generationProgress?.percent : undefined
  const status = active ? (generationProgress?.stage === 'upload' ? t('准备中…') : percent === undefined ? t('生成中…') : t('当前步骤 {n}%', { n: percent })) : state === 'failed' ? t('失败') : t('排队中')
  return (
    <div data-pending={pose.id} className={cn(frame, 'bg-background', active && 'ring-2 ring-primary ring-inset', state === 'failed' && 'ring-2 ring-destructive ring-inset')}>
      <img src={referenceImageUrl(shownPose(pose))} alt="" className={cn('h-full w-full object-contain opacity-25 invert', active && 'animate-pulse motion-reduce:animate-none')} />
      <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-sm font-medium">
        {active && <LoaderCircleIcon className="size-7 animate-spin text-primary motion-reduce:animate-none" />}
        <span className="rounded-full bg-black/70 px-3 py-1 text-xs text-white">{status}</span>
      </div>
      {percent !== undefined && <span aria-hidden className="absolute bottom-0 left-0 h-1 bg-primary transition-[width]" style={{ width: `${percent}%` }} />}
    </div>
  )
}

/** While selecting (`picked` is set), a click on the image chooses it. */
function ShotTile({ shot, name, repair, onOpen, picked, onPick }: { shot: Shot; name: string; repair?: 'active' | 'queued'; onOpen: () => void; picked?: boolean; onPick: () => void }) {
  const tile = useRef<HTMLDivElement>(null)
  // A long session has hundreds of shots, so only those near the visible part are loaded.
  const [near, setNear] = useState(false)
  useEffect(() => {
    const sheet = tile.current?.closest('[data-sheet]')
    if (!tile.current || !sheet) return
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); observer.disconnect() } }, { root: getComputedStyle(sheet).overflowY === 'auto' ? sheet : null, rootMargin: '500px' })
    observer.observe(tile.current)
    return () => observer.disconnect()
  }, [])
  const selecting = picked !== undefined
  return (
    <div ref={tile} className="group relative min-w-0">
      <button type="button" aria-label={selecting ? t('选择成片：{name}', { name }) : t('打开：{name}', { name })} title={name} aria-pressed={picked} onClick={selecting ? onPick : onOpen} className={cn(frame, 'bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring')}>
        {near && <TileImage id={shot.id} name={name} dim={selecting && !picked} />}
        <span className={cn('absolute inset-0 rounded-xl ring-inset transition', picked ? 'ring-4 ring-primary' : 'group-hover:ring-2 group-hover:ring-white/50')} />
        {repair && !selecting && <span role="status" className="absolute inset-x-0 top-1/2 mx-auto flex w-max -translate-y-1/2 items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white">{repair === 'active' ? <><LoaderCircleIcon className="size-4 animate-spin text-primary motion-reduce:animate-none" />{t('正在修复细节…')}</> : t('排队中')}</span>}
        <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/75 to-transparent px-2.5 pt-8 pb-2 text-left text-xs font-medium text-white opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">{name}</span>
      </button>
      {shot.repaired && !selecting && <SparklesIcon aria-label={t('已修复细节')} className="pointer-events-none absolute right-2 bottom-2 size-4.5 text-white drop-shadow-[0_1px_2px_black]" />}
      {shot.isNew && !selecting && <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{t('新成片')}</span>}
      {selecting ? (
        <span aria-hidden className={cn('pointer-events-none absolute top-2 right-2 flex size-8 items-center justify-center rounded-full border-2 border-white shadow', picked ? 'bg-primary text-primary-foreground' : 'bg-black/40')}>{picked && <CheckIcon className="size-5" />}</span>
      ) : (
        <button type="button" aria-label={t('收藏：{name}', { name })} aria-pressed={Boolean(shot.favorite)} onClick={() => void updatePhotoshoot((state) => toggleFavorite(state, shot.id))} className={cn('absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-black/55 text-white transition outline-none hover:bg-black/80 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring', !shot.favorite && '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100')}>
          <StarIcon className={cn('size-4', shot.favorite && 'fill-primary text-primary')} />
        </button>
      )}
      {selecting && shot.favorite && <StarIcon aria-label={t('收藏')} className="absolute bottom-2 left-2 size-5 fill-primary text-primary drop-shadow" />}
    </div>
  )
}

function TileImage({ id, name, dim }: { id: string; name: string; dim: boolean }) {
  const { url } = useShotImage(id)
  return url && <img src={url} alt={name} className={cn('h-full w-full object-cover object-top transition', dim && 'opacity-60')} />
}
