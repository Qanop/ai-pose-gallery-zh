import { SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { PromptEditor } from '@/components/common/PromptEditor'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { poseName, t } from '@/i18n'
import { groupShotPrompt, type PoseSet, promptStillFits, type Shot, shotJob } from '@/lib/photoshoot'
import { poseImagePath, referenceImageUrl } from '@/lib/recipeImages'
import { promptFamily } from '@/lib/shotPrompt'
import { useShotImage } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import type { StartJobs } from './useStartJobs'

interface Props {
  shot: Shot
  set: PoseSet
  pose: PoseItem
  start: StartJobs
  /** `started` is true when a new image was requested. */
  onClose: (started: boolean) => void
}

/** Shoot one result again with its own prompt, next to the pose it should match. The old shot stays. */
export function FixShotDialog({ shot, set, pose, start, onClose }: Props) {
  const { recipe, apiConfig } = useStudio()
  const family = promptFamily(apiConfig)
  // Loaded here: the preview that opened this dialog releases its own copy when it closes.
  const { url: imageUrl } = useShotImage(shot.id)
  // A prompt written for another image order or scene would mix up the references.
  const [prompt, setPrompt] = useState(() => (promptStillFits(shot, apiConfig, set) ? shot.prompt : groupShotPrompt(recipe, apiConfig, set, pose)))
  const automatic = groupShotPrompt(recipe, apiConfig, set, pose)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose(false)}>
      <DialogContent className="max-h-[90dvh] w-[95vw] max-w-5xl overflow-y-auto p-4 sm:max-w-5xl">
        <DialogHeader><DialogTitle className="pr-8 text-base">{t('修正成片：{name}', { name: poseName(pose) })}</DialogTitle></DialogHeader>
        <div className="grid min-w-0 gap-4 sm:grid-cols-[260px_minmax(0,1fr)]">
          <div className="grid grid-cols-2 content-start gap-2 sm:grid-cols-1">
            <img src={referenceImageUrl(poseImagePath(pose))} alt={t('目标姿势')} className="aspect-3/4 w-full rounded-xl bg-white object-contain" />
            {imageUrl ? <img src={imageUrl} alt={t('当前成片')} className="aspect-3/4 w-full rounded-xl bg-muted object-contain" /> : <Skeleton className="aspect-3/4 w-full rounded-xl" />}
          </div>
          <div className="grid min-w-0 content-start gap-3">
            <PromptEditor scope={`fix:${family}`} kind="shot" family={family} value={prompt} automatic={automatic} label={t('这张图的提示词')} rows={14} onChange={(text) => setPrompt(text ?? automatic)} />
            <p className="text-xs text-muted-foreground">{t('只影响这张图，使用当前的模型与参数。原图会保留。')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!prompt.trim()}
                onClick={() => {
                  if (prompt !== automatic) void recordPrompt(`fix:${family}`, prompt)
                  void start('shot', (config) => [shotJob(recipe, config, set, pose, promptFamily(config) === family ? prompt : undefined, shot.id)])
                  onClose(true)
                }}
              >
                <SparklesIcon />{t('重新生成这张')}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
