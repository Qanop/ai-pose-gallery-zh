import { SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { poseName, t } from '@/i18n'
import { groupShotPrompt, type PoseSet, type Shot, shotJob } from '@/lib/photoshoot'
import { poseImagePath, referenceImageUrl } from '@/lib/recipeImages'
import { promptFamily } from '@/lib/shotPrompt'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import type { StartJobs } from './useStartJobs'

interface Props {
  shot: Shot
  imageUrl: string
  set: PoseSet
  pose: PoseItem
  start: StartJobs
  onClose: () => void
}

/** Shoot one result again with its own prompt, next to the pose it should match. The old shot stays. */
export function FixShotDialog({ shot, imageUrl, set, pose, start, onClose }: Props) {
  const { recipe, apiConfig } = useStudio()
  const family = promptFamily(apiConfig)
  // A prompt written for another image order would mix up the references.
  const [prompt, setPrompt] = useState(() => (shot.family === family ? shot.prompt : groupShotPrompt(recipe, apiConfig, set, pose)))
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] w-[95vw] max-w-3xl overflow-y-auto p-4 sm:max-w-3xl">
        <DialogHeader><DialogTitle className="pr-8 text-base">{t('修正成片：{name}', { name: poseName(pose) })}</DialogTitle></DialogHeader>
        <div className="grid min-w-0 gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
          <div className="grid grid-cols-2 content-start gap-2 sm:grid-cols-1">
            <img src={referenceImageUrl(poseImagePath(pose))} alt={t('目标姿势')} className="aspect-3/4 w-full rounded-xl bg-white object-contain" />
            <img src={imageUrl} alt={t('当前成片')} className="aspect-3/4 w-full rounded-xl bg-muted object-contain" />
          </div>
          <div className="grid min-w-0 content-start gap-3">
            <Textarea value={prompt} rows={16} aria-label={t('这张图的提示词')} className="font-mono text-xs leading-relaxed" onChange={(e) => setPrompt(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('只影响这张图，使用当前的模型与参数。原图会保留。')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!prompt.trim()}
                onClick={() => {
                  void start('shot', (config) => [shotJob(recipe, config, set, pose, promptFamily(config) === family ? prompt : undefined)])
                  onClose()
                }}
              >
                <SparklesIcon />{t('重新生成这张')}
              </Button>
              <Button variant="outline" onClick={() => setPrompt(groupShotPrompt(recipe, apiConfig, set, pose))}>{t('恢复整组提示词')}</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
