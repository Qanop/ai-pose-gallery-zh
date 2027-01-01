import { useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, Columns2Icon, DownloadIcon, ImageUpscaleIcon, LoaderCircleIcon, Maximize2Icon, SparklesIcon, StarIcon, Trash2Icon, WandSparklesIcon } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { isTyping } from '@/components/editor/keys'
import { Button } from '@/components/ui/button'
import { characterName, costumeName, getLang, t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { canRepair, type Shot, toggleFavorite } from '@/lib/photoshoot'
import { shownPose, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { updatePhotoshoot, useShotImage } from '@/store/photoshootStore'
import { repairShot, useRepairs } from '@/store/repairStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'

interface Props {
  shot: Shot
  /** Everything the arrows go through. */
  shots: Shot[]
  at: number
  name: string
  /** Missing when it was taken out of the group. */
  pose?: PoseItem
  earlier?: Shot
  /** No window lies on top, so the keys belong to the photo. */
  idle: boolean
  onShow: (id: string) => void
  onZoom: OpenZoom
  onFix?: () => void
  onPose: () => void
  onDelete: () => void
}

const lookName = ({ look }: Shot) => look && (look.kind === 'costume' ? costumeName({ id: look.id, 服装名称: look.name }) : characterName({ id: look.id, 姓名: look.name }))

function shotTime({ createdAt }: Shot): string {
  const date = new Date(createdAt), today = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(getLang(), { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: '2-digit', minute: '2-digit' })
}

const Tool = ({ label, pressed, disabled, onClick, children }: { label: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) => (
  <Button variant="ghost" size="icon" className={cn('size-10 rounded-full max-sm:w-9', pressed && 'bg-white/16')} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>{children}</Button>
)

/** How many pictures the film strip loads on each side of the open one. */
const REEL = 14

/** One shot large, next to the pose it was meant to show, with everything that can be done with it. */
export function ShotLoupe({ shot, shots, at, name, pose, earlier, idle, onShow, onZoom, onFix, onPose, onDelete }: Props) {
  const { apiConfig } = useStudio()
  const navigate = useNavigate()
  const { url, extension } = useShotImage(shot.id)
  const [comparing, setComparing] = useState(false)
  const [sending, setSending] = useState(false)
  const repairable = useSpaceModel(apiConfig, 'swap')
  const repairing = useRepairs().ids.includes(shot.id)
  const shown = useRef('')
  useEffect(() => { shown.current = shot.id; return () => { shown.current = '' } }, [shot.id])
  const repair = async () => {
    const id = await repairShot(apiConfig, shot)
    if (!id) return
    toast.success(t('已修复细节，原图保留'))
    // Whoever waited for it wants to see it.
    if (shown.current === shot.id) onShow(id)
  }
  const both = comparing && earlier !== undefined
  const go = (by: number) => onShow(shots[(at + by + shots.length) % shots.length].id)
  const star = () => void updatePhotoshoot((state) => toggleFavorite(state, shot.id))
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (!idle || event.defaultPrevented || isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[role=dialog]')) return
    if (event.key === 'Escape') onShow('')
    // Arrows on a slider move the slider.
    else if (event.target instanceof HTMLInputElement) return
    else if (event.key === 'ArrowLeft') go(-1)
    else if (event.key === 'ArrowRight') go(1)
    else if (event.key.toLowerCase() === 's') star()
    else return
    event.preventDefault()
  })
  useEffect(() => { const listen = (event: KeyboardEvent) => key(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen) }, [])
  const edit = async () => {
    setSending(true)
    try {
      const { addFromUrl } = await import('@/store/editorStore')
      await addFromUrl(apiConfig, name, url)
      void navigate({ to: '/editor' })
    } catch {
      toast.error(t('图片读取失败'))
      setSending(false)
    }
  }
  const from = Math.max(0, at - REEL)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" className="min-h-10 bg-background" title={`${t('全部成片')} (Esc)`} onClick={() => onShow('')}><ArrowLeftIcon />{t('全部成片')}</Button>
        <div className="min-w-0 flex-1 pl-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{[lookName(shot), shot.place?.name, shotTime(shot)].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{at + 1} / {shots.length}</span>
      </div>
      <div className="relative h-[62dvh] min-h-0 @3xl:h-auto @3xl:flex-1">
        <div className={cn('absolute inset-0 grid gap-2', both && 'grid-cols-2')}>
          {both && <Compared shot={earlier} label={shotTime(earlier)} />}
          <figure className="relative flex min-h-0 min-w-0 items-center justify-center">
            {url && <button type="button" aria-label={t('放大：{name}', { name })} onClick={() => onZoom(url)} className="flex h-full max-w-full cursor-zoom-in items-center justify-center outline-none focus-visible:ring-3 focus-visible:ring-ring"><img src={url} alt={name} draggable={false} className="max-h-full max-w-full rounded-lg object-contain" /></button>}
            {both && <figcaption className="absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">{shotTime(shot)}</figcaption>}
            {repairing && <span role="status" className="absolute bottom-3 flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-2 text-sm font-medium text-white"><LoaderCircleIcon className="size-4 animate-spin text-primary motion-reduce:animate-none" />{t('正在修复细节…')}</span>}
          </figure>
        </div>
        {shots.length > 1 && [-1, 1].map((by) => (
          <button key={by} type="button" aria-label={by < 0 ? t('上一张图片') : t('下一张图片')} onClick={() => go(by)} className={cn('absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white outline-none hover:bg-black/80 focus-visible:ring-3 focus-visible:ring-ring', by < 0 ? 'left-1' : 'right-1')}>{by < 0 ? <ChevronLeftIcon /> : <ChevronRightIcon />}</button>
        ))}
        {pose && !both && (
          <button type="button" title={t('目标姿势')} aria-label={t('目标姿势')} onClick={onPose} className="absolute top-0 right-0 w-16 overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-black/20 outline-none hover:ring-2 hover:ring-primary focus-visible:ring-3 focus-visible:ring-ring @3xl:w-24"><img src={referenceImageUrl(shownPose(pose))} alt="" className="aspect-3/4 w-full object-contain" /></button>
        )}
      </div>
      <div className="mx-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-[1.625rem] bg-(--panel) p-1.5 max-sm:gap-0 max-sm:px-1">
        <Tool label={`${t('收藏')} (S)`} pressed={Boolean(shot.favorite)} onClick={star}><StarIcon className={cn(shot.favorite && 'fill-primary text-primary')} /></Tool>
        {earlier && <Tool label={both ? t('结束对比') : earlier.id === shot.fixOf ? t('与原图对比') : t('与上一张对比')} pressed={both} onClick={() => setComparing(!comparing)}><Columns2Icon /></Tool>}
        <Tool label={t('全屏')} disabled={!url} onClick={() => onZoom(url)}><Maximize2Icon /></Tool>
        <Button variant="ghost" className="min-h-10 rounded-full px-2.5 @3xl:px-4" disabled={!onFix} onClick={onFix}><WandSparklesIcon />{t('修正')}</Button>
        <Button variant="ghost" className="min-h-10 rounded-full px-2.5 @3xl:px-4" disabled={!repairable || repairing || !canRepair(shots, shot)} title={!repairable ? t('需要 ComfyUI 与 FLUX.2 klein。') : canRepair(shots, shot) ? t('整张照片重绘一遍，更大更清晰，人物与颜色不变。特效请在之后添加。') : t('这张已经修复过')} onClick={() => void repair()}><SparklesIcon />{t('修复细节')}</Button>
        <Button variant="ghost" className="min-h-10 rounded-full px-2.5 @3xl:px-4" disabled={!url || sending} onClick={() => void edit()}>{sending ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <ImageUpscaleIcon />}{t('在编辑台打开')}</Button>
        <Button variant="ghost" size="icon" className="size-10 rounded-full max-sm:w-9" asChild><a href={url || undefined} download={`photoshoot-${shot.id}.${extension}`} aria-label={t('下载')} title={t('下载')}><DownloadIcon /></a></Button>
        <Tool label={t('删除成片：{name}', { name })} onClick={onDelete}><Trash2Icon /></Tool>
      </div>
      <div role="group" aria-label={t('全部成片')} className="scroll-quiet flex min-w-0 gap-1.5 overflow-x-auto p-1 @3xl:justify-center-safe">
        {shots.slice(from, at + REEL + 1).map((item) => <ReelShot key={item.id} id={item.id} picked={item.id === shot.id} onOpen={() => onShow(item.id)} />)}
      </div>
    </div>
  )
}

function ReelShot({ id, picked, onOpen }: { id: string; picked: boolean; onOpen: () => void }) {
  const { url } = useShotImage(id)
  const tile = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (picked) tile.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [picked])
  return (
    <button ref={tile} type="button" aria-label={t('打开这张成片')} aria-current={picked} onClick={onOpen} className={cn('h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-background transition outline-none focus-visible:ring-3 focus-visible:ring-ring', picked ? 'ring-2 ring-primary' : 'opacity-55 hover:opacity-100')}>
      {url && <img src={url} alt="" className="h-full w-full object-cover object-top" />}
    </button>
  )
}

function Compared({ shot, label }: { shot: Shot; label: string }) {
  const { url } = useShotImage(shot.id)
  return (
    <figure className="relative flex min-h-0 min-w-0 items-center justify-center">
      {url && <img src={url} alt={label} draggable={false} className="max-h-full max-w-full rounded-lg object-contain" />}
      <figcaption className="absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">{label}</figcaption>
    </figure>
  )
}
