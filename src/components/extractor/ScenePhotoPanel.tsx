import { Link } from '@tanstack/react-router'
import { CameraIcon, CheckIcon, ImagePlusIcon, SparklesIcon, Trash2Icon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
import { useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { activeSet, FIRST_PROPOSALS, patchSet, type Proposal } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { newScene, sceneJobs, type ScenePhoto } from '@/lib/sceneExtract'
import { cn } from '@/lib/utils'
import { editScene, updateMyScenes, updatePhotoshoot, updateScenePhotos, useMyScenes, usePhotoshoot, useScenePhotos } from '@/store/photoshootStore'
import { PhotoDrop } from './PhotoDrop'
import type { ExtractPanelProps } from './PosePanel'
import { ProposalCard } from './ProposalCard'

const LIGHTS = [{ keep: true, label: '保留灯具' }, { keep: false, label: '移除灯具' }]

export function ScenePhotoPanel({ canGenerate, templateFor, start, onZoom }: ExtractPanelProps) {
  const { state: photos, loaded } = useScenePhotos()
  const { state: saved } = useMyScenes()
  const { statesOf } = useQueue()
  const untouched = photos.filter((photo) => !photo.proposals.length)
  const patch = (id: string, change: Partial<ScenePhoto>) => updateScenePhotos((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)))

  const saveChosen = async (photo: ScenePhoto, title: string, chosen: Proposal[]) => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const scenes = chosen.map((proposal, i) => newScene(proposal.id, earlier + i ? `${title} ${earlier + i + 1}` : title, proposal.url, photo.hint))
    const ids = new Set(chosen.map((proposal) => proposal.id))
    await updateMyScenes((list) => [...scenes, ...list])
    await patch(photo.id, { proposals: photo.proposals.map((proposal) => (ids.has(proposal.id) ? { ...proposal, added: true } : proposal)) })
    toast.success(t('已保存到「我的场景」'))
  }

  return (
    <>
      <Section
        title={t('从照片提取场景')}
        desc={t('上传影棚布景或拍摄地点的照片，人物会被移除，只留下空的场景。图片会发送给当前的生图服务。')}
        className="@lg/section:grid-cols-1"
        actions={untouched.length > 1 && (
          <Button size="sm" disabled={!canGenerate} onClick={() => void start('pose', (config) => untouched.flatMap((photo) => sceneJobs(photo, FIRST_PROPOSALS, config, templateFor(config))))}>
            <SparklesIcon />{t('全部生成（{n} 次请求）', { n: untouched.length * FIRST_PROPOSALS })}
          </Button>
        )}
      >
        <PhotoDrop label={t('点击或拖入影棚或地点的照片，可多选')} fallbackName={t('提取的场景')} disabled={!loaded} onAdd={(photo) => updateScenePhotos((list) => [...list, photo])} />
        {photos.map((photo) => {
          const title = poseTitle(photo.hint, photo.name)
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
              addedLabel={t('已保存')}
              addLabel={(n) => t('保存到我的场景（{n}）', { n })}
              onPropose={(count) => void start('pose', (config) => sceneJobs(photo, count, config, templateFor(config)))}
              onAdd={(chosen) => void saveChosen(photo, title, chosen)}
              onRemove={() => void updateScenePhotos((list) => list.filter((item) => item.id !== photo.id))}
              onZoom={onZoom}
            >
              <div role="group" aria-label={t('照明设备')} className="grid grid-cols-2 rounded-lg bg-muted p-0.5 text-xs">
                {LIGHTS.map(({ keep, label }) => (
                  <button key={label} type="button" aria-pressed={Boolean(photo.keepLights) === keep} onClick={() => void patch(photo.id, { keepLights: keep })}
                    className={cn('rounded-md px-1.5 py-1.5 font-medium transition', Boolean(photo.keepLights) === keep ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                    {t(label)}
                  </button>
                ))}
              </div>
              <Textarea
                value={photo.hint ?? ''}
                maxLength={300}
                rows={2}
                className="text-xs"
                aria-label={t('场景描述：{name}', { name: title })}
                placeholder={t('描述场景（可留空），如：砖墙旧仓库，木地板，右侧大窗')}
                onChange={(e) => void patch(photo.id, { hint: e.target.value })}
              />
              <Button size="sm" variant="outline" disabled={photoSaved} onClick={() => { void updateMyScenes((list) => [newScene(photo.id, title, photo.url, photo.hint), ...list]).then(() => toast.success(t('已保存到「我的场景」'))) }}>
                {photoSaved ? <CheckIcon /> : <ImagePlusIcon />}{photoSaved ? t('已保存') : t('直接保存照片')}
              </Button>
            </ProposalCard>
          )
        })}
      </Section>
      <MyScenes onZoom={onZoom} />
    </>
  )
}

function MyScenes({ onZoom }: Pick<ExtractPanelProps, 'onZoom'>) {
  const { state: scenes } = useMyScenes()
  const { state } = usePhotoshoot()
  const set = activeSet(state)
  if (!scenes.length) return null
  return (
    <Section
      title={t('我的场景（{n}）', { n: scenes.length })}
      desc={set ? t('选用后，选组「{name}」会在这个场景中拍摄。', { name: set.name }) : t('先在写真连拍页面建立姿势选组，再选用场景。')}
      className="grid-cols-1 @sm/section:grid-cols-2 @lg/section:grid-cols-2 @3xl/section:grid-cols-3"
      actions={<Button size="sm" variant="outline" asChild><Link to="/photoshoot"><CameraIcon />{t('去连拍')}</Link></Button>}
    >
      {scenes.map((scene) => {
        const used = set?.sceneImage?.id === scene.id
        return (
          <div key={scene.id} className={cn('min-w-0 space-y-1.5 rounded-2xl bg-background p-2 ring-2', used ? 'ring-primary' : 'ring-transparent')}>
            <button type="button" aria-label={t('放大：{name}', { name: scene.name })} onClick={() => onZoom(scene.url, scenes.map((item) => item.url))} className="block aspect-4/3 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
              <img src={scene.url} alt={scene.name} className="h-full w-full object-contain" />
            </button>
            <Input value={scene.name} maxLength={80} className="h-7 px-2 text-xs" aria-label={t('场景名称')} onChange={(e) => void editScene(scene.id, { name: e.target.value })} />
            <Textarea value={scene.words ?? ''} maxLength={300} rows={2} className="text-xs" aria-label={t('场景描述：{name}', { name: scene.name })} placeholder={t('写进提示词的说明（可留空）')} onChange={(e) => void editScene(scene.id, { words: e.target.value })} />
            <div className="flex gap-1">
              <Button size="sm" variant={used ? 'secondary' : 'default'} className="flex-1" disabled={used || !set} onClick={() => { if (set) void updatePhotoshoot((current) => patchSet(current, set.id, { sceneImage: scene })); toast.success(t('已选用：{name}', { name: scene.name })) }}>
                <CheckIcon />{used ? t('使用中') : t('选用')}
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={t('删除场景：{name}', { name: scene.name })} onClick={() => { if (window.confirm(t('从「我的场景」删除「{name}」？此操作无法撤销。', { name: scene.name }))) void updateMyScenes((list) => list.filter((item) => item.id !== scene.id)) }}><Trash2Icon /></Button>
            </div>
          </div>
        )
      })}
    </Section>
  )
}
