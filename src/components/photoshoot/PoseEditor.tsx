import { ArrowLeftIcon, ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, LoaderCircleIcon, Trash2Icon } from 'lucide-react'
import { PickTile } from '@/components/common/PickTile'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { focusDialog } from '@/components/common/focusDialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { poseName, t, term } from '@/i18n'
import { describePose, movePose, patchPose, type PoseSet, removePose } from '@/lib/photoshoot'
import { poseHasDepth, poseImagePath, poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { poseText, type PromptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { updatePhotoshoot } from '@/store/photoshootStore'
import type { PoseItem } from '@/types/gallery'
import { FramingTiles } from './FramingChoice'
import type { JobState } from './useQueue'

interface Props {
  set: PoseSet
  /** The visible poses of the group, to move from one to the next. */
  poses: PoseItem[]
  pose: PoseItem
  family: PromptFamily
  /** State of a depth map that is being made. */
  depth?: JobState
  onShow: (id: string | null) => void
  onZoom: OpenZoom
  onDepth: () => void
}

/** Everything that can be set for one pose, next to a large picture of it. */
export function PoseEditor({ set, poses, pose, family, depth, onShow, onZoom, onDepth }: Props) {
  const at = poses.indexOf(pose)
  const patch = (change: Partial<PoseItem>) => void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, change))
  const picture = referenceImageUrl(poseImagePath(pose))
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onShow(null) }}>
      <DialogContent onOpenAutoFocus={focusDialog} className="flex max-h-[92dvh] flex-col gap-4 overflow-y-auto p-4 sm:max-w-4xl sm:p-6">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-base leading-snug">{poseName(pose)}{pose.角度 ? ` · ${term(pose.角度)}` : ''}</DialogTitle>
          <DialogDescription>{t('第 {n} 个，共 {total} 个', { n: at + 1, total: poses.length })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="min-w-0 space-y-2">
            <button type="button" aria-label={t('放大：{name}', { name: poseName(pose) })} onClick={() => onZoom(picture)} className="flex max-h-[38dvh] w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-xl bg-muted md:aspect-3/4 md:max-h-none">
              <img src={picture} alt={poseName(pose)} className="max-h-[38dvh] w-full object-contain md:h-full md:max-h-none" />
            </button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-10" disabled={at === 0} onClick={() => onShow(poses[at - 1].id)}><ChevronLeftIcon />{t('上一个姿势')}</Button>
              <Button variant="outline" className="h-10" disabled={at === poses.length - 1} onClick={() => onShow(poses[at + 1].id)}>{t('下一个姿势')}<ChevronRightIcon /></Button>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <section className="space-y-2">
              <h3 className="font-medium">{t('景别')}</h3>
              <p className="text-xs text-muted-foreground">{t('绿框内是照片会拍到的部分。')}</p>
              <FramingTiles label={t('景别')} value={pose.framing ?? 'full'} onChange={(framing) => patch({ framing })} />
            </section>
            <section className="space-y-2">
              <h3 className="font-medium">{t('姿势描述')}</h3>
              <p className="text-xs text-muted-foreground">{t('写进提示词。留空时使用灰色的自动描述。')}</p>
              <Textarea
                value={pose.姿势说明 ?? ''}
                maxLength={200}
                rows={3}
                className="resize-none"
                aria-label={t('姿势描述：{name}', { name: poseName(pose) })}
                placeholder={poseText(pose, family) || t('描述姿势，如：盘腿坐在地上')}
                onChange={(e) => {
                  const value = e.target.value.replace(/\n+/g, ' ')
                  // Library poses keep their name; the words only replace what the prompt says about them.
                  patch(pose.source === 'custom' ? describePose(value, t('照片姿势')) : { 姿势说明: value })
                }}
              />
            </section>
            <section className="space-y-2">
              <h3 className="font-medium">{t('姿势参考')}</h3>
              <p className="text-xs text-muted-foreground">{t('图像模型照着描的图。白模适合大多数姿势；四肢前后重叠时，深度图更清楚。')}</p>
              {poseHasDepth(pose) ? (
                <div className="grid grid-cols-3 gap-3">
                  {[false, true].map((useDepth) => <PickTile key={String(useDepth)} label={useDepth ? t('深度图') : t('白模')} name={useDepth ? t('深度图') : t('白模')} picked={Boolean(pose.useDepth) === useDepth} onPick={() => patch({ useDepth })} image={referenceImageUrl(poseThumbPath(pose, useDepth))} aspect="aspect-3/4" fit="contain" />)}
                </div>
              ) : (
                <Button variant="outline" className="h-auto min-h-10 whitespace-normal" disabled={Boolean(depth)} onClick={onDepth}>
                  {depth ? <><LoaderCircleIcon className={cn(depth === 'active' && 'animate-spin motion-reduce:animate-none')} />{t('深度图排队中')}</> : t('生成深度图')}
                </Button>
              )}
            </section>
            <section className="mt-auto flex flex-wrap items-center gap-2 border-t pt-4">
              <Button variant="outline" size="sm" disabled={at === 0} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, -1))}><ArrowLeftIcon />{t('提前拍')}</Button>
              <Button variant="outline" size="sm" disabled={at === poses.length - 1} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, 1))}>{t('推后拍')}<ArrowRightIcon /></Button>
              <Button variant="ghost" size="sm" className="ml-auto text-destructive" onClick={() => { onShow(null); void updatePhotoshoot((state) => removePose(state, set.id, pose.id)) }}><Trash2Icon />{t('移除')}</Button>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
