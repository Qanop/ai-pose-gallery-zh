import { Link } from '@tanstack/react-router'
import { ImageIcon, LoaderCircleIcon, Maximize2Icon, RulerIcon, ScanLineIcon } from 'lucide-react'
import { RoomView } from '@/components/backgrounds/RoomView'
import { Field, Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { patchSet, type PoseSet, type SceneItem } from '@/lib/photoshoot'
import { promptFamily, takesScenePicture } from '@/lib/shotPrompt'
import { updatePhotoshoot, useMyScenes } from '@/store/photoshootStore'
import { measureSavedScene, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

/** Where the group is shot: a saved place, or the plain studio background. */
export function ScenePanel({ set, onZoom }: { set: PoseSet; onZoom: OpenZoom }) {
  const { apiConfig } = useStudio()
  const { state: saved } = useMyScenes()
  const chosen = set.sceneImage
  // A scene stays usable in its group after it was deleted from the library.
  const scenes = chosen && !saved.some((scene) => scene.id === chosen.id) ? [chosen, ...saved] : saved
  const canMeasure = useSpaceModel(apiConfig, 'room') && promptFamily(apiConfig) === 'flux'
  const work = useSpaceWork()
  const measuring = Boolean(chosen && work[chosen.id])
  const choose = (sceneImage?: SceneItem) => {
    void updatePhotoshoot((state) => patchSet(state, set.id, { sceneImage, ...(sceneImage?.id !== chosen?.id && { spot: undefined }) }))
    if (sceneImage && canMeasure && !sceneImage.space) void measureSavedScene(apiConfig, sceneImage)
  }
  return (
    <Section
      id="shoot-scene"
      step={2}
      title={t('拍摄场景')}
      desc={t('整组都在这里拍摄。不选时使用纯净的浅灰棚拍背景。')}
      className="@lg/section:grid-cols-1"
      actions={<><Button size="sm" variant="outline" asChild><Link to="/extractor" search={{ tab: 'scenes' }}><ScanLineIcon />{t('从照片提取')}</Link></Button><Button size="sm" variant="outline" asChild><Link to="/backgrounds"><ImageIcon />{t('背景库')}</Link></Button></>}
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 @md/section:grid-cols-3">
        <PickTile label={t('默认棚拍背景')} name={t('默认棚拍背景')} picked={!chosen} onPick={() => choose()} aspect="aspect-4/3">
          <span className="absolute inset-0 bg-linear-to-b from-neutral-200 to-neutral-300" />
        </PickTile>
        {scenes.map((scene) => (
          <PickTile key={scene.id} label={t('选用场景：{name}', { name: scene.name })} name={scene.name} picked={chosen?.id === scene.id} onPick={() => choose(scene)} image={scene.url} aspect="aspect-4/3"
            corner={<button type="button" aria-label={t('放大：{name}', { name: scene.name })} onClick={() => onZoom(scene.url, scenes.map((item) => item.url))} className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/85"><Maximize2Icon className="size-4" /></button>} />
        ))}
      </div>
      {chosen && !takesScenePicture(apiConfig) && <p className="text-xs text-amber-700 dark:text-amber-400">{t('当前的生图服务或工作流不能接收场景图，只会使用下面的文字与场景说明。')}</p>}
      {chosen?.space && canMeasure && <RoomView set={set} url={chosen.url} name={chosen.name} space={chosen.space} />}
      {chosen && !chosen.space && canMeasure && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <Button size="sm" variant="outline" disabled={measuring} onClick={() => void measureSavedScene(apiConfig, chosen)}>
            {measuring ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <RulerIcon />}{measuring ? t('正在测量空间…') : t('测量空间')}
          </Button>
          {t('测量后，人物会以真实大小站在这个背景里。')}
        </div>
      )}
      <Field label={chosen ? t('补充说明（可留空）') : t('用文字描述场景（可留空）')} htmlFor="set-scene">
        <Input id="set-scene" value={set.scene} placeholder={chosen ? t('例如：傍晚，暖色灯光') : t('例如：海边日落，暖色逆光，浅景深')} onChange={(e) => void updatePhotoshoot((state) => patchSet(state, set.id, { scene: e.target.value }))} />
      </Field>
    </Section>
  )
}
