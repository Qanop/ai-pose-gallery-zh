import { Link } from '@tanstack/react-router'
import { CameraIcon, CheckIcon, LoaderCircleIcon, RulerIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { DescribeButton } from '@/components/extractor/DescribeButton'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { DESCRIPTION_LIMIT } from '@/lib/describe'
import { activeSet, patchSet, type SceneItem } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { editScene, updateMyScenes, updatePhotoshoot, useMyScenes, usePhotoshoot } from '@/store/photoshootStore'
import { describeSavedScene, isDescribing, measureSavedScene, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

/** Worth a search field from here on. */
const MANY = 7

/** What a background looks like in words, and how large it is. */
export function SceneFields({ scene }: { scene: SceneItem }) {
  const { apiConfig } = useStudio()
  const canMeasure = useSpaceModel(apiConfig, 'room')
  const canDescribe = useSpaceModel(apiConfig, 'words')
  const work = useSpaceWork()
  const measuring = Boolean(work[scene.id])
  return (
    <>
      <Textarea value={scene.words ?? ''} maxLength={DESCRIPTION_LIMIT.scene} rows={2} className="text-xs" aria-label={t('背景描述：{name}', { name: scene.name })} placeholder={t('写进提示词的说明（可留空）')} onChange={(e) => void editScene(scene.id, { words: e.target.value })} />
      {canDescribe && <DescribeButton busy={isDescribing(work, scene.id)} filled={Boolean(scene.words?.trim())} onClick={() => void describeSavedScene(apiConfig, scene)} />}
      {scene.space ? (
        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground"><RulerIcon className="size-3.5 shrink-0 text-emerald-600" />{t('已测量：地面延伸 {depth} 米，镜头高 {eye} 米', { depth: scene.space.depth.toFixed(1), eye: scene.space.eye.toFixed(1) })}</p>
      ) : canMeasure ? (
        <Button size="sm" variant="outline" disabled={measuring} onClick={() => void measureSavedScene(apiConfig, scene)}>
          {measuring ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <RulerIcon />}{measuring ? t('正在测量空间…') : t('测量空间')}
        </Button>
      ) : <p className="px-1 text-xs text-muted-foreground">{t('尚未测量：人物大小由模型决定')}</p>}
    </>
  )
}

/** Every saved background: extracted, cleaned up or uploaded as it was. */
export function BackgroundLibrary({ onZoom }: { onZoom: OpenZoom }) {
  const { apiConfig } = useStudio()
  const { state: scenes, loaded } = useMyScenes()
  const { state } = usePhotoshoot()
  const canMeasure = useSpaceModel(apiConfig, 'room')
  const work = useSpaceWork()
  const [query, setQuery] = useState('')
  const set = activeSet(state)
  const words = query.trim().toLowerCase()
  const shown = words ? scenes.filter((scene) => `${scene.name} ${scene.words ?? ''}`.toLowerCase().includes(words)) : scenes
  const unmeasured = scenes.filter((scene) => !scene.space && !work[scene.id])

  const use = (scene: SceneItem) => {
    if (!set) return
    void updatePhotoshoot((current) => patchSet(current, set.id, { sceneImage: scene, spot: undefined }))
    toast.success(t('已选用：{name}', { name: scene.name }))
  }

  return (
    <Section
      title={t('背景库（{n}）', { n: scenes.length })}
      desc={set ? t('选用后，选组「{name}」会在这个背景中拍摄。', { name: set.name }) : t('先在写真连拍页面建立姿势选组，再选用背景。')}
      className="grid-cols-1 @sm/section:grid-cols-2 @lg/section:grid-cols-2 @3xl/section:grid-cols-3"
      actions={
        <>
          {canMeasure && unmeasured.length > 1 && <Button size="sm" variant="outline" onClick={() => void (async () => { for (const scene of unmeasured) await measureSavedScene(apiConfig, scene) })()}><RulerIcon />{t('测量全部（{n}）', { n: unmeasured.length })}</Button>}
          <Button size="sm" variant="outline" asChild><Link to="/photoshoot"><CameraIcon />{t('去连拍')}</Link></Button>
        </>
      }
    >
      {scenes.length >= MANY && (
        <div className="relative col-span-full">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} className="bg-background pl-9" aria-label={t('搜索背景')} placeholder={t('搜索背景')} />
        </div>
      )}
      {loaded && !scenes.length && <p className="col-span-full flex min-h-32 items-center justify-center rounded-xl bg-background px-4 text-center text-sm text-muted-foreground">{t('还没有背景。上传照片，或从照片中提取后保存到这里。')}</p>}
      {words && !shown.length && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">{t('没有找到匹配的背景')}</p>}
      {shown.map((scene) => {
        const used = set?.sceneImage?.id === scene.id
        return (
          <div key={scene.id} className={cn('flex min-w-0 flex-col gap-1.5 rounded-2xl bg-background p-2 ring-2', used ? 'ring-primary' : 'ring-transparent')}>
            <button type="button" aria-label={t('放大：{name}', { name: scene.name })} onClick={() => onZoom(scene.url, shown.map((item) => item.url))} className="block aspect-4/3 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
              <img src={scene.url} alt={scene.name} className="h-full w-full object-contain" />
            </button>
            <Input value={scene.name} maxLength={80} className="h-7 px-2 text-xs" aria-label={t('背景名称')} onChange={(e) => void editScene(scene.id, { name: e.target.value })} />
            <SceneFields scene={scene} />
            <div className="mt-auto flex gap-1">
              <Button size="sm" variant={used ? 'secondary' : 'default'} className="flex-1" disabled={used || !set} onClick={() => use(scene)}><CheckIcon />{used ? t('使用中') : t('选用')}</Button>
              <Button size="icon-sm" variant="ghost" aria-label={t('删除背景：{name}', { name: scene.name })} onClick={() => { if (window.confirm(t('从背景库删除「{name}」？此操作无法撤销。', { name: scene.name }))) void updateMyScenes((list) => list.filter((item) => item.id !== scene.id)) }}><Trash2Icon /></Button>
            </div>
          </div>
        )
      })}
    </Section>
  )
}
