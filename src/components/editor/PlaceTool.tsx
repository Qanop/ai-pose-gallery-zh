import { Link } from '@tanstack/react-router'
import { ImageIcon, ImagesIcon, RotateCcwIcon, SunIcon, TextCursorInputIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { Slider } from '@/components/common/Slider'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { toCanvas } from '@/lib/pictureCanvas'
import { montage } from '@/lib/swapPicture'
import { type Adjust, NO_ADJUST, PLACE_CHANGES, PLACE_IDEAS } from '@/lib/swapPlan'
import type { MeasuredPlace } from '@/services/swapPlace'
import { changePlace, patchEditor, updateEditor, useEditor } from '@/store/editorStore'
import { useMyScenes } from '@/store/photoshootStore'
import { currentPlan } from './currentPlan'
import { LoraFold } from './LoraFold'
import { Apply, Chips, Heading, Panel, Tabs, Wait } from './parts'
import { type ToolProps, usePixels, usePreview } from './tool'

const SOURCES = [
  { id: 'scene', icon: ImagesIcon, label: '我的背景' },
  { id: 'words', icon: TextCursorInputIcon, label: '文字描述' },
  { id: 'same', icon: SunIcon, label: '原地变美' },
] as const
const HINTS = { scene: '背景库里的照片，视角按人物照片调整', words: '圣诞客厅、雪中木屋、海滩，或自己写', same: '同一个地方，晴天、有雪或更整洁' }

const signed = (value: number, digits: number, unit: string) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}${unit}`
const sliders = (): { key: keyof Adjust; label: string; min: number; max: number; step: number; text: (value: number) => string; flat?: boolean }[] => [
  { key: 'side', label: t('左右'), min: -1.5, max: 1.5, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
  { key: 'distance', label: t('远近'), min: -1.5, max: 3, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
  { key: 'turn', label: t('绕人物旋转'), min: -40, max: 40, step: 1, text: (v) => signed(v, 0, '°') },
  { key: 'height', label: t('相机高度'), min: -1, max: 1.5, step: 0.05, text: (v) => signed(v, 2, ' m'), flat: true },
  { key: 'tilt', label: t('向下俯角'), min: -25, max: 25, step: 1, text: (v) => signed(v, 0, '°') },
]
const SIDE = 640

export function PlaceTool({ config, photo, url, cut, ready, setPreview, setMode, setHandlers }: ToolProps) {
  const { state } = useEditor()
  const { state: scenes } = useMyScenes()
  const chosen = currentPlan(state, scenes)
  const scene = state.from === 'scene' ? scenes.find(({ id }) => id === state.sceneId) : undefined
  const picture = usePixels(url, SIDE)
  const [measured, setMeasured] = useState<{ id: string; place?: MeasuredPlace; failed?: string; view?: typeof import('@/services/swapPlace').viewPlace }>()
  useEffect(() => {
    if (!scene) return
    let current = true
    void import('@/services/swapPlace').then(async ({ measurePlace, viewPlace }) => { const place = await measurePlace(config, scene); if (current) setMeasured({ id: scene.id, place, view: viewPlace }) })
      .catch((error) => { if (current) setMeasured({ id: scene.id, failed: error instanceof Error ? error.message : String(error) }) })
    return () => { current = false }
  }, [scene?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const now = scene && measured?.id === scene.id ? measured : undefined
  const flat = now?.place && cut && !(now.place.space && cut.view)
  const { adjust } = state
  const showing = Boolean(scene && now?.place && cut && picture)
  usePreview(setPreview, () => {
    if (!scene || !now?.place || !now.view || !cut || !picture) return null
    return toCanvas(montage(picture, cut.mask, now.view(now.place, cut.view, { from: 'scene', scene, words: '', adjust }, picture.width, picture.height)))
  }, [now, cut, picture, adjust, scene])

  // The place can also be moved on the photo itself.
  const change = useMemo(() => (key: 'side' | 'distance' | 'turn', by: number) => {
    const { min, max } = sliders().find((slider) => slider.key === key)!
    void updateEditor((old) => ({ ...old, adjust: { ...old.adjust, [key]: Math.min(max, Math.max(min, old.adjust[key] + by)) } }))
  }, [])
  useEffect(() => {
    if (!showing) return
    setMode('object')
    setHandlers({ onMove: (dx) => change('side', -dx * 3), onScale: (factor) => change('distance', flat ? (factor - 1) * 3 : (1 - factor) * 3) })
    return () => { setMode('move'); setHandlers({}) }
  }, [showing, flat, change, setMode, setHandlers])

  const toggle = (id: string) => void patchEditor({ changes: state.changes.includes(id) ? state.changes.filter((item) => item !== id) : [...state.changes, id] })
  const make = (all: boolean) => {
    if (!chosen) return
    for (const item of all ? state.photos : [photo]) void changePlace(config, item, chosen.plan, chosen.name, chosen.scene)
  }
  const missing = !ready ? t('需要 ComfyUI 与 FLUX.2 klein。') : cut === null ? t('照片里没有找到人物') : !chosen ? (state.from === 'scene' ? t('请选择一个背景。') : state.from === 'words' ? t('请选择或描述一个地方。') : t('请选择要改变什么。')) : undefined
  const changes = (label: string, placeholder: string, hint?: string) => (
    <>
      <div><Heading>{label}</Heading><Chips label={label} options={PLACE_CHANGES} value={state.changes} onPick={toggle} />{hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}</div>
      <Field label={t('自己补充（可留空）')} htmlFor="place-extra"><Textarea id="place-extra" rows={2} className="bg-background" value={state.extra} placeholder={placeholder} onChange={(event) => void patchEditor({ extra: event.target.value })} /></Field>
    </>
  )
  return (
    <Panel title={t('更换背景')} hint={t('光线与影子会随新环境调整。')}
      action={<><Apply label={t('更换背景')} ai reason={missing} onClick={() => make(false)} />{state.photos.length > 1 && chosen && ready && <Button size="sm" variant="ghost" className="w-full" onClick={() => make(true)}>{t('用于全部 {n} 张照片', { n: state.photos.length })}</Button>}</>}>
      <Tabs label={t('新的环境')} options={SOURCES} value={state.from} onPick={(from) => void patchEditor({ from })} />
      <p className="text-sm text-muted-foreground">{t(HINTS[state.from])}</p>
      {state.from === 'scene' && (
        <>
          {scenes.length === 0 && <p className="text-sm text-muted-foreground">{t('背景库还是空的。先在那里加入一张背景照片。')}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            {scenes.map((item) => <PickTile key={item.id} label={t('选用场景：{name}', { name: item.name })} name={item.name} picked={item.id === state.sceneId} image={item.url} aspect="aspect-4/3" onPick={() => void patchEditor({ sceneId: item.id === state.sceneId ? undefined : item.id, adjust: NO_ADJUST })} />)}
          </div>
          <Button size="sm" variant="outline" asChild><Link to="/backgrounds"><ImageIcon />{t('加入背景照片')}</Link></Button>
          {scene && (
            <div>
              <Heading>{t('位置与视角')}</Heading>
              {now?.failed ? <p className="text-sm text-amber-700 dark:text-amber-400">{t('预览失败：{reason}', { reason: now.failed })}</p> : !now?.place ? <Wait>{t('正在测量空间…')}</Wait> : cut && (
                <>
                  <p className="mb-2 text-xs text-muted-foreground">{flat ? t('无法计算这个背景的视角，请手动移动与缩放。') : cut.view!.measured ? t('背景已按照片的相机高度、俯角与距离调整。模糊处会在生成时补全。') : t('照片里看不到地面，相机高度是估计值。如果透视不对，请调整下面的滑块。')} {t('也可以直接在照片上拖动背景，滚轮改变远近。')}</p>
                  {sliders().filter((slider) => !flat || slider.flat).map(({ key, label, min, max, step, text }) => <Slider key={key} label={label} value={adjust[key]} min={min} max={max} step={step} text={text(adjust[key])} onChange={(value) => void patchEditor({ adjust: { ...adjust, [key]: value } })} />)}
                  {Object.values(adjust).some(Boolean) && <Button size="sm" variant="ghost" onClick={() => void patchEditor({ adjust: NO_ADJUST })}><RotateCcwIcon />{t('恢复计算值')}</Button>}
                </>
              )}
            </div>
          )}
          {changes(t('同时改变这个地方（可选）'), t('例如：桌上放一支蜡烛'))}
        </>
      )}
      {state.from === 'words' && (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            {PLACE_IDEAS.map(({ id, label }) => <PickTile key={id} label={t(label)} name={t(label)} picked={state.idea === id} image={`/img/place/${id}.webp`} aspect="aspect-4/5" onPick={() => void patchEditor({ idea: state.idea === id ? undefined : id })} />)}
          </div>
          <Field label={state.idea ? t('自己补充（可留空）') : t('描述这个地方')} htmlFor="place-words" hint={t('示例图只表示风格，每次生成的地方都不同。')}>
            <Textarea id="place-words" rows={2} className="bg-background" value={state.words} placeholder={t('例如：有落地窗的白色房间，窗外下雪')} onChange={(event) => void patchEditor({ words: event.target.value })} />
          </Field>
        </>
      )}
      {state.from === 'same' && changes(t('变成什么样'), t('例如：沙滩上没有垃圾，海水清澈'), t('地方、地平线与相机保持不变，可以同时选择多项。'))}
      <LoraFold />
    </Panel>
  )
}
