import { CheckIcon, ImagePlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { DESCRIPTION_LIMIT, withDescription } from '@/lib/describe'
import { FIRST_PROPOSALS, type Proposal, type SourcePhoto } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { type Cleanup, cleanupOf, newScene, sceneJobs, type ScenePhoto } from '@/lib/sceneExtract'
import { updateScenePhotos, useMyScenes, useScenePhotos } from '@/store/photoshootStore'
import { describe, isDescribing, saveScenes, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import { CleanupChoice } from './CleanupChoice'
import { DescribeButton } from './DescribeButton'
import type { Extraction } from './extraction'
import type { ExtractPanelProps } from './poseExtraction'

export type SceneExtraction = Pick<ExtractPanelProps, 'canGenerate' | 'templateFor' | 'start'> & {
  /** The extractor starts with a card to describe the place. The library saves at once, and cleans up only on request. */
  cleanFirst?: boolean
}

export function useSceneExtraction({ canGenerate, templateFor, start, cleanFirst = true }: SceneExtraction): Extraction {
  const { apiConfig } = useStudio()
  const canDescribe = useSpaceModel(apiConfig, 'words')
  const work = useSpaceWork()
  const [clean, setClean] = useState(cleanFirst)
  const [cleanup, setCleanup] = useState<Cleanup[]>(['lights'])
  const { state: photos, loaded } = useScenePhotos()
  const { state: saved } = useMyScenes()
  const { statesOf } = useQueue()
  const untouched = photos.filter((photo) => !photo.proposals.length)
  const patch = (id: string, change: Partial<ScenePhoto>) => updateScenePhotos((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)))

  const describePhoto = (photo: ScenePhoto) => describe(apiConfig, 'scene', photo, (words) => updateScenePhotos((list) => list.map((item) => (item.id === photo.id ? withDescription(item, words, photo.hint) : item))))

  const saveChosen = async (photo: ScenePhoto, title: string, chosen: Proposal[]) => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const scenes = chosen.map((proposal, i) => newScene(proposal.id, earlier + i ? `${title} ${earlier + i + 1}` : title, proposal.url, photo.hint))
    const ids = new Set(chosen.map((proposal) => proposal.id))
    await patch(photo.id, { proposals: photo.proposals.map((proposal) => (ids.has(proposal.id) ? { ...proposal, added: true } : proposal)) })
    await saveScenes(apiConfig, scenes)
  }

  const addPhoto = async (photo: SourcePhoto) => {
    if (!clean) return saveScenes(apiConfig, [newScene(photo.id, photo.name, photo.url)])
    const added: ScenePhoto = { ...photo, cleanup }
    await updateScenePhotos((list) => [...list, added])
    // The next upload does not wait, but the proposals do: what the place looks like goes into their prompt.
    void describePhoto(added).then((hint) => {
      if (!cleanFirst && canGenerate) void start('pose', (config) => sceneJobs({ ...added, hint }, FIRST_PROPOSALS, config, templateFor(config)))
    })
  }

  return {
    title: t('添加背景'),
    text: t('上传影棚布景或拍摄地点的照片。可以直接保存，也可以先清理：移除人物和杂物，只留下空的场景。清理与测量时，图片会发送给当前的生图服务。'),
    dropLabel: t('点击或拖入影棚或地点的照片，可多选'),
    loaded,
    read: { fallbackName: t('背景'), onAdd: addPhoto },
    all: untouched.length > 1 ? { requests: untouched.length * FIRST_PROPOSALS, start: () => void start('pose', (config) => untouched.flatMap((photo) => sceneJobs(photo, FIRST_PROPOSALS, config, templateFor(config)))) } : undefined,
    options: (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex min-h-8 items-center gap-2 text-sm font-medium"><Switch checked={clean} onCheckedChange={setClean} />{t('上传后先清理')}</label>
        {clean && <CleanupChoice value={cleanup} onChange={setCleanup} />}
        {!clean && <span className="text-xs text-muted-foreground">{t('照片会原样存入背景库')}</span>}
        {clean && !cleanFirst && <span className="text-xs text-muted-foreground">{t('上传后立即生成 {n} 个清理版本，选好的再存入背景库', { n: FIRST_PROPOSALS })}</span>}
      </div>
    ),
    items: photos.map((photo) => {
      const title = poseTitle(photo.hint, photo.name)
      const describing = isDescribing(work, photo.id)
      // An empty place needs no extraction.
      const photoSaved = saved.some((scene) => scene.id === photo.id)
      return {
        photo, title, describing,
        wide: photo.aspect === 'landscape',
        pending: statesOf((target) => target.kind === 'scene' && target.photoId === photo.id),
        addedLabel: t('已保存'),
        addLabel: (n) => t('保存到背景库（{n}）', { n }),
        onPropose: (count) => void start('pose', (config) => sceneJobs(photo, count, config, templateFor(config))),
        onAdd: (chosen) => void saveChosen(photo, title, chosen),
        onRemove: () => void updateScenePhotos((list) => list.filter((item) => item.id !== photo.id)),
        children: (
          <>
            <CleanupChoice value={cleanupOf(photo)} onChange={(value) => void patch(photo.id, { cleanup: value })} />
            <Textarea
              value={photo.hint ?? ''}
              maxLength={DESCRIPTION_LIMIT.scene}
              rows={2}
              className="text-xs"
              aria-label={t('场景描述：{name}', { name: title })}
              placeholder={t('描述场景（可留空），如：砖墙旧仓库，木地板，右侧大窗')}
              onChange={(e) => void patch(photo.id, { hint: e.target.value })}
            />
            {canDescribe && <DescribeButton busy={describing} filled={Boolean(photo.hint?.trim())} onClick={() => void describePhoto(photo)} />}
            <Button size="sm" variant="outline" disabled={photoSaved} onClick={() => { void saveScenes(apiConfig, [newScene(photo.id, title, photo.url, photo.hint)]) }}>
              {photoSaved ? <CheckIcon /> : <ImagePlusIcon />}{photoSaved ? t('已保存') : t('直接保存照片')}
            </Button>
          </>
        ),
      }
    }),
  }
}
