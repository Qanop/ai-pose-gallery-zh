import { ArrowLeftIcon, ArrowRightIcon, CameraIcon, ChevronLeftIcon, ChevronRightIcon, LayoutGridIcon, LoaderCircleIcon, Trash2Icon } from 'lucide-react'
import { PickTile } from '@/components/common/PickTile'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { poseName, t, term } from '@/i18n'
import { describePose, movePose, patchPose, type PoseSet, removePose } from '@/lib/photoshoot'
import { isTurned, viewLabel } from '@/lib/poseView'
import { poseHasDepth, poseImagePath, poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { poseText, type PromptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { updatePhotoshoot } from '@/store/photoshootStore'
import type { ApiConfig, PoseItem } from '@/types/gallery'
import { FramingTiles } from './FramingChoice'
import { ShotAngle } from './ShotAngle'
import type { JobState } from './useQueue'

interface Props {
  config: ApiConfig
  set: PoseSet
  /** The visible poses of the group, to move from one to the next. */
  poses: PoseItem[]
  pose: PoseItem
  family: PromptFamily
  taken: number
  /** It is being shot, so it has to stay in the group. */
  busy: boolean
  /** State of a depth map that is being made. */
  depth?: JobState
  onShow: (id: string | null) => void
  onZoom: OpenZoom
  onDepth: () => void
  /** Missing while nothing can be shot. */
  onShoot?: () => void
}

/** Everything that can be set for one pose. */
export function PoseSettings({ config, set, poses, pose, family, taken, busy, depth, onShow, onZoom, onDepth, onShoot }: Props) {
  const at = poses.indexOf(pose)
  const patch = (change: Partial<PoseItem>) => void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, change))
  const picture = referenceImageUrl(poseImagePath(pose))
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1">
        <Button variant="ghost" className="-ml-2 min-h-10" onClick={() => onShow(null)}><LayoutGridIcon />{t('全部姿势')}</Button>
        <Button variant="ghost" size="icon" className="ml-auto size-10" disabled={at === 0} aria-label={t('上一个姿势')} title={t('上一个姿势')} onClick={() => onShow(poses[at - 1].id)}><ChevronLeftIcon /></Button>
        <span className="text-sm text-muted-foreground tabular-nums">{at + 1} / {poses.length}</span>
        <Button variant="ghost" size="icon" className="size-10" disabled={at === poses.length - 1} aria-label={t('下一个姿势')} title={t('下一个姿势')} onClick={() => onShow(poses[at + 1].id)}><ChevronRightIcon /></Button>
      </div>
      <div className="flex gap-3.5">
        <button type="button" aria-label={t('放大：{name}', { name: poseName(pose) })} onClick={() => onZoom(picture)} className="aspect-3/4 w-32 shrink-0 cursor-zoom-in overflow-hidden rounded-xl bg-white outline-none focus-visible:ring-3 focus-visible:ring-ring">
          <img src={picture} alt={poseName(pose)} className="h-full w-full object-contain" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <h2 className="text-base leading-snug font-semibold [overflow-wrap:anywhere]">{poseName(pose)}</h2>
          <p className="text-xs text-muted-foreground">{[pose.角度 && term(pose.角度), isTurned(pose) && viewLabel(pose.view), taken > 0 && t('已拍 {n}', { n: taken })].filter(Boolean).join(' · ')}</p>
          <Button variant="ghost" className="mt-auto min-h-10 w-full bg-white/14 hover:bg-white/20" disabled={!onShoot} onClick={onShoot}><CameraIcon />{taken ? t('补拍') : t('只拍这张')}</Button>
        </div>
      </div>
      <ShotAngle config={config} set={set} pose={pose} />
      <section>
        <h3 className="text-sm font-medium">{t('景别')}</h3>
        <p className="mt-1 mb-2.5 text-xs text-muted-foreground">{t('框内是照片会拍到的部分。')}</p>
        <FramingTiles label={t('景别')} value={pose.framing ?? 'full'} onChange={(framing) => patch({ framing })} />
      </section>
      <section>
        <h3 className="text-sm font-medium">{t('姿势描述')}</h3>
        <p className="mt-1 mb-2.5 text-xs text-muted-foreground">{t('写进提示词。留空时使用灰色的自动描述。')}</p>
        <Textarea
          value={pose.姿势说明 ?? ''}
          maxLength={200}
          rows={4}
          className="resize-none bg-background"
          aria-label={t('姿势描述：{name}', { name: poseName(pose) })}
          placeholder={poseText(pose, family) || t('描述姿势，如：盘腿坐在地上')}
          onChange={(e) => {
            const value = e.target.value.replace(/\n+/g, ' ')
            // Library poses keep their name; the words only replace what the prompt says about them.
            patch(pose.source === 'custom' ? describePose(value, t('照片姿势')) : { 姿势说明: value })
          }}
        />
      </section>
      <section>
        <h3 className="text-sm font-medium">{t('姿势参考')}</h3>
        <p className="mt-1 mb-2.5 text-xs text-pretty text-muted-foreground">{t('图像模型照着描的图。白模适合大多数姿势；四肢前后重叠时，深度图更清楚。')}</p>
        {poseHasDepth(pose) ? (
          <div className="grid grid-cols-3 gap-2.5">
            {[false, true].map((useDepth) => <PickTile key={String(useDepth)} label={useDepth ? t('深度图') : t('白模')} name={useDepth ? t('深度图') : t('白模')} picked={Boolean(pose.useDepth) === useDepth} onPick={() => patch({ useDepth })} image={referenceImageUrl(poseThumbPath(pose, useDepth))} aspect="aspect-3/4" fit="contain" />)}
          </div>
        ) : (
          <Button variant="ghost" className="h-auto min-h-10 bg-background whitespace-normal" disabled={Boolean(depth)} onClick={onDepth}>
            {depth ? <><LoaderCircleIcon className={cn(depth === 'active' && 'animate-spin motion-reduce:animate-none')} />{t('深度图排队中')}</> : t('生成深度图')}
          </Button>
        )}
      </section>
      <section className="flex flex-wrap items-center gap-1.5 border-t border-border pt-4">
        <Button variant="ghost" size="sm" className="min-h-10 bg-background" disabled={at === 0} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, -1))}><ArrowLeftIcon />{t('提前拍')}</Button>
        <Button variant="ghost" size="sm" className="min-h-10 bg-background" disabled={at === poses.length - 1} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, 1))}>{t('推后拍')}<ArrowRightIcon /></Button>
        <Button variant="ghost" size="icon" className="ml-auto size-10" disabled={busy} aria-label={t('从选组移除：{name}', { name: poseName(pose) })} title={t('移除')} onClick={() => { onShow(null); void updatePhotoshoot((state) => removePose(state, set.id, pose.id)) }}><Trash2Icon /></Button>
      </section>
    </div>
  )
}
