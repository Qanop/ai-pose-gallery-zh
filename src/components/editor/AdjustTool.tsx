import { RotateCcwIcon } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { blendMasked, softBorder } from '@/lib/editPicture'
import { applyEdit, type Edit, NO_EDIT } from '@/lib/photoLook'
import { invertMask, toCanvas } from '@/lib/pictureCanvas'
import type { Pixels } from '@/lib/roomCamera'
import type { Mask } from '@/lib/swapPicture'
import { outlineOf, runEdit } from '@/store/editorStore'
import { spaceService } from '@/store/spaceWork'
import { Apply, BrushBar, Panel, Percent, Tabs } from './parts'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

type Area = 'all' | 'person' | 'place' | 'brush'
const AREAS: readonly { id: Area; label: string }[] = [{ id: 'all', label: '整张' }, { id: 'person', label: '人物' }, { id: 'place', label: '背景' }, { id: 'brush', label: '画笔' }]
const SLIDERS: readonly { key: keyof Edit; label: string }[] = [
  { key: 'exposure', label: '曝光' }, { key: 'contrast', label: '对比度' }, { key: 'highlights', label: '高光' }, { key: 'shadows', label: '阴影' },
  { key: 'temperature', label: '色温' }, { key: 'tint', label: '色调' }, { key: 'saturation', label: '饱和度' },
]

const edited = (picture: Pixels, edit: Edit, mask: Mask | null) => { const made = applyEdit(picture, edit); return mask ? blendMasked(picture, made, mask) : made }

/** Brightness and color of the photo or a part of it. */
export function AdjustTool({ config, photo, photos, url, cut, ready, pad, brush, setBrush, setMode, setPreview }: ToolProps) {
  const [area, setArea] = useState<Area>('all')
  const [edit, setEdit] = useState<Edit>(NO_EDIT)
  const strokes = useSyncExternalStore(pad.subscribe, pad.snapshot)
  useEffect(() => { if (area !== 'brush') return; setMode('brush'); return () => setMode('move') }, [area, setMode])
  const picture = usePixels(url, PREVIEW)
  const changed = Object.values(edit).some(Boolean)
  const maskOf = () => { const painted = area === 'brush' ? pad.read() : null; return area === 'brush' ? painted && softBorder(painted) : area === 'all' || !cut ? null : area === 'person' ? cut.mask : invertMask(cut.mask) }
  const nothing = area === 'brush' && pad.empty
  usePreview(setPreview, () => (picture && changed && !nothing ? toCanvas(edited(picture, edit, maskOf())) : null), [picture, edit, area, cut, strokes])
  const apply = (all: boolean) => {
    const mask = maskOf()
    for (const item of all ? photos : [photo]) void runEdit(item, [t('调整'), t(AREAS.find(({ id }) => id === area)!.label)].join(' · '), async (full, from) => {
      let part = mask
      if (item !== photo && area !== 'all') {
        const person = await outlineOf(config, from, ready)
        if (!person) throw new Error(t('照片里没有找到人物'))
        part = area === 'person' ? person : invertMask(person)
      }
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace')
      return { kind: 'adjust', blob: await toPhoto(edited(await pixels(full), edit, part)) }
    })
    setEdit(NO_EDIT); pad.finish()
  }
  return (
    <Panel title={t('调整')} hint={t('亮度与颜色，用于整张照片或其中一部分。')} action={<Apply label={t('应用调整')} reason={!changed ? t('请移动一个滑块。') : nothing ? t('请先在照片上涂抹。') : undefined} all={area === 'brush' ? undefined : { count: photos.length, onClick: () => apply(true) }} onClick={() => apply(false)} />}>
      <Tabs label={t('范围')} options={AREAS.filter(({ id }) => cut || id === 'all' || id === 'brush')} value={area} onPick={setArea} />
      {area === 'brush' && <BrushBar pad={pad} brush={brush} setBrush={setBrush} cut={cut} />}
      <div>{SLIDERS.map(({ key, label }) => <Percent key={key} label={t(label)} value={edit[key]} min={key === 'exposure' ? -2 : -100} max={key === 'exposure' ? 2 : 100} step={key === 'exposure' ? 0.05 : 1} unit="" onChange={(value) => setEdit({ ...edit, [key]: value })} />)}</div>
      {changed && <Button size="sm" variant="ghost" onClick={() => setEdit(NO_EDIT)}><RotateCcwIcon />{t('重置')}</Button>}
    </Panel>
  )
}
