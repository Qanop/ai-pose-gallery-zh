import { CheckIcon, ImagePlusIcon, SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { DESCRIPTION_LIMIT, withDescription } from '@/lib/describe'
import { FIRST_PROPOSALS, type Proposal, type SourcePhoto } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { type Cleanup, cleanupOf, newScene, sceneJobs, type ScenePhoto } from '@/lib/sceneExtract'
import { cn } from '@/lib/utils'
import { updateScenePhotos, useMyScenes, useScenePhotos } from '@/store/photoshootStore'
import { describe, isDescribing, saveScenes, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import { DescribeButton } from './DescribeButton'
import { PhotoDrop } from './PhotoDrop'
import type { ExtractPanelProps } from './PosePanel'
import { ProposalCard } from './ProposalCard'

const CLEANUP: { kind: Cleanup; label: string }[] = [{ kind: 'lights', label: '灯具与线缆' }, { kind: 'clutter', label: '杂物' }, { kind: 'text', label: '文字与标志' }]

function CleanupChoice({ value, onChange }: { value: Cleanup[]; onChange: (value: Cleanup[]) => void }) {
  return (
    <div role="group" aria-label={t('除人物外还要移除')} className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted-foreground">{t('还要移除')}</span>
      {CLEANUP.map(({ kind, label }) => {
        const on = value.includes(kind)
        return (
          <button key={kind} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((item) => item !== kind) : [...value, kind])}
            className={cn('flex min-h-8 items-center gap-1 rounded-full border px-2.5 font-medium transition', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
            {on && <CheckIcon className="size-3" />}{t(label)}
          </button>
        )
      })}
    </div>
  )
}

type Props = Pick<ExtractPanelProps, 'canGenerate' | 'templateFor' | 'start' | 'onZoom'> & {
  /** The extractor starts with a card to describe the place. The library saves at once, and cleans up only on request. */
  cleanFirst?: boolean
}

export function ScenePhotoPanel({ canGenerate, templateFor, start, onZoom, cleanFirst = true }: Props) {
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

  return (
    <Section
      title={t('添加背景')}
      desc={t('上传影棚布景或拍摄地点的照片。可以直接保存，也可以先清理：移除人物和杂物，只留下空的场景。清理与测量时，图片会发送给当前的生图服务。')}
      className="@lg/section:grid-cols-1"
      actions={untouched.length > 1 && (
        <Button size="sm" disabled={!canGenerate} onClick={() => void start('pose', (config) => untouched.flatMap((photo) => sceneJobs(photo, FIRST_PROPOSALS, config, templateFor(config))))}>
          <SparklesIcon />{t('全部生成（{n} 次请求）', { n: untouched.length * FIRST_PROPOSALS })}
        </Button>
      )}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex min-h-8 items-center gap-2 text-sm font-medium"><Switch checked={clean} onCheckedChange={setClean} />{t('上传后先清理')}</label>
        {clean && <CleanupChoice value={cleanup} onChange={setCleanup} />}
        {!clean && <span className="text-xs text-muted-foreground">{t('照片会原样存入背景库')}</span>}
        {clean && !cleanFirst && <span className="text-xs text-muted-foreground">{t('上传后立即生成 {n} 个清理版本，选好的再存入背景库', { n: FIRST_PROPOSALS })}</span>}
      </div>
      <PhotoDrop label={t('点击或拖入影棚或地点的照片，可多选')} fallbackName={t('背景')} disabled={!loaded} onAdd={addPhoto} />
      {photos.map((photo) => {
        const title = poseTitle(photo.hint, photo.name)
        const describing = isDescribing(work, photo.id)
        // An empty place needs no extraction.
        const photoSaved = saved.some((scene) => scene.id === photo.id)
        return (
          <ProposalCard
            key={photo.id}
            photo={photo}
            wide={photo.aspect === 'landscape'}
            title={title}
            pending={statesOf((target) => target.kind === 'scene' && target.photoId === photo.id)}
            canGenerate={canGenerate}
            describing={describing}
            addedLabel={t('已保存')}
            addLabel={(n) => t('保存到背景库（{n}）', { n })}
            onPropose={(count) => void start('pose', (config) => sceneJobs(photo, count, config, templateFor(config)))}
            onAdd={(chosen) => void saveChosen(photo, title, chosen)}
            onRemove={() => void updateScenePhotos((list) => list.filter((item) => item.id !== photo.id))}
            onZoom={onZoom}
          >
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
          </ProposalCard>
        )
      })}
    </Section>
  )
}
