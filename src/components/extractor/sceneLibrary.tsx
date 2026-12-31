import { CheckIcon, RulerIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { SceneFields } from '@/components/backgrounds/BackgroundLibrary'
import { Field } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { MAIN_BUTTON, SIDE_BUTTON } from '@/components/common/ToolStage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { activeSet, patchSet } from '@/lib/photoshoot'
import { editScene, updateMyScenes, updatePhotoshoot, useMyScenes, usePhotoshoot } from '@/store/photoshootStore'
import { measureSavedScene, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { Library } from './extraction'
import type { ExtractPanelProps } from './poseExtraction'
import { ZoomButton } from './ZoomButton'

/** Saved backgrounds as pictures, with the settings of the chosen one. */
export function useSceneLibrary({ onZoom }: ExtractPanelProps): Library {
  const { apiConfig } = useStudio()
  const { state: scenes } = useMyScenes()
  const { state } = usePhotoshoot()
  const canMeasure = useSpaceModel(apiConfig, 'room')
  const work = useSpaceWork()
  const [id, setId] = useState('')
  const set = activeSet(state)
  const scene = scenes.find((item) => item.id === id) ?? scenes.find((item) => item.id === set?.sceneImage?.id) ?? scenes[0]
  const used = Boolean(scene && set?.sceneImage?.id === scene.id)
  const unmeasured = scenes.filter((item) => !item.space && !work[item.id])
  return {
    label: t('背景库'),
    count: scenes.length,
    empty: { title: t('还没有背景'), text: t('还没有背景。上传照片，或从照片中提取后保存到这里。') },
    sheet: (
      <div className="grid gap-x-2.5 gap-y-5 [grid-template-columns:repeat(auto-fill,minmax(min(14rem,100%),1fr))]">
        {scenes.map((item) => (
          <PickTile key={item.id} label={t('查看：{name}', { name: item.name })} name={item.name} note={set?.sceneImage?.id === item.id ? t('使用中') : undefined} picked={item === scene} onPick={() => setId(item.id)} image={item.url} aspect="aspect-4/3"
            corner={<ZoomButton name={item.name} onClick={() => onZoom(item.url, scenes.map((one) => one.url))} />} />
        ))}
      </div>
    ),
    panel: scene && (
      <div className="grid gap-5">
        <img src={scene.url} alt={scene.name} className="max-h-60 w-full rounded-xl bg-background object-contain" />
        <Field label={t('背景名称')} htmlFor="scene-name"><Input id="scene-name" key={scene.id} value={scene.name} maxLength={80} onChange={(e) => void editScene(scene.id, { name: e.target.value })} /></Field>
        <div className="grid gap-2"><SceneFields key={scene.id} scene={scene} /></div>
        <p className="text-[0.8125rem] text-muted-foreground">{set ? t('选用后，选组「{name}」会在这个背景中拍摄。', { name: set.name }) : t('先在写真连拍页面建立姿势选组，再选用背景。')}</p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" className="min-h-9 bg-background" aria-label={t('删除背景：{name}', { name: scene.name })} onClick={() => { if (window.confirm(t('从背景库删除「{name}」？此操作无法撤销。', { name: scene.name }))) void updateMyScenes((list) => list.filter((item) => item.id !== scene.id)) }}><Trash2Icon />{t('删除')}</Button>
        </div>
      </div>
    ),
    action: scene && (
      <>
        <Button data-apply className={MAIN_BUTTON} disabled={used || !set} onClick={() => { if (!set) return; void updatePhotoshoot((current) => patchSet(current, set.id, { sceneImage: scene, spot: undefined })); toast.success(t('已选用：{name}', { name: scene.name })) }}><CheckIcon />{used ? t('使用中') : t('选用')}</Button>
        {canMeasure && unmeasured.length > 1 && <Button variant="ghost" className={SIDE_BUTTON} onClick={() => void (async () => { for (const item of unmeasured) await measureSavedScene(apiConfig, item) })()}><RulerIcon />{t('测量全部（{n}）', { n: unmeasured.length })}</Button>}
      </>
    ),
  }
}
