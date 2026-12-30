import { PlusIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { LightBall } from '@/components/light/LightBall'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { lightPresets } from '@/lib/lightPresets'
import type { Pixels } from '@/lib/roomCamera'
import { fromReading, type Lamp, LAMP_PLACES, LIGHT_LOOKS, MOST_LAMPS, newLamp, NO_LIGHT, relight, type StudioLight } from '@/lib/studioLight'
import { cn } from '@/lib/utils'
import { toCanvas } from '@/lib/pictureCanvas'
import { editFile, editWork, findSurfaces, outlineOf, runEdit, useEditImage, withFile } from '@/store/editorStore'
import { useLightSetups } from '@/store/lightStore'
import { spaceService, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { Apply, Color, DrawnTile, Heading, Panel, Percent, Wait } from './parts'
import { LampPlan } from './LampPlan'
import { PREVIEW, type ToolProps, usePixels, usePreview } from './tool'

export function LightTool({ config, photo, photos, step, url, cut, ready, setPreview }: ToolProps) {
  const canRead = useSpaceModel(config, 'surfaces')
  const busy = Boolean(useSpaceWork()[editWork.surfaces(step.surfaces)])
  const surfacesUrl = useEditImage(editFile.surfaces(step.surfaces), busy ? 1 : 0)
  const picture = usePixels(url, PREVIEW), surfaces = usePixels(surfacesUrl, PREVIEW)
  const small = usePixels(url, 180), smallSurfaces = usePixels(surfacesUrl, 180)
  const { state: setups } = useLightSetups()
  const [light, setLight] = useState<StudioLight>(NO_LIGHT)
  const [chosen, setChosen] = useState<string>()
  const [picked, setPicked] = useState<string>()
  const lamp = light.lamps.find(({ id }) => id === picked) ?? light.lamps[0]
  const change = (next: Partial<StudioLight>) => { setChosen(undefined); setLight({ ...light, ...next }) }
  const changeLamp = (id: string, next: Partial<Lamp>) => change({ lamps: light.lamps.map((item) => (item.id === id ? { ...item, ...next } : item)) })
  const add = (place: (typeof LAMP_PLACES)[number]) => {
    const made = newLamp(place)
    // The first lamp is only visible when the light of the photo becomes weaker.
    change({ lamps: [...light.lamps, made], ...(light === NO_LIGHT && { person: 45, place: 45 }) })
    setPicked(made.id)
  }
  const mask = cut?.mask ?? null

  useEffect(() => { if (canRead && !surfacesUrl && !busy) void findSurfaces(config, step) }, [canRead, step.surfaces]) // eslint-disable-line react-hooks/exhaustive-deps
  usePreview(setPreview, () => (picture && surfaces && light !== NO_LIGHT ? toCanvas(relight(picture, surfaces, mask, light)) : null), [picture, surfaces, mask, light])
  const looks = useMemo<Record<string, Pixels>>(() => (small && smallSurfaces && cut !== undefined ? Object.fromEntries(LIGHT_LOOKS.map((look) => [look.id, relight(small, smallSurfaces, mask, look.light)])) : {}), [small, smallSurfaces, mask, cut])
  const library = [...setups.flatMap(({ id, name, reading }) => (reading ? [{ id, name, reading }] : [])), ...lightPresets().map(({ id, name, reading }) => ({ id, name, reading: reading! }))]

  const apply = (all: boolean) => {
    const name = LIGHT_LOOKS.find(({ id }) => id === chosen)
    for (const item of all ? photos : [photo]) void runEdit(item, [t('光线'), name && t(name.label)].filter(Boolean).join(' · '), async (full, from) => {
      const { pixels } = await spaceService(), { toPhoto } = await import('@/services/swapPlace')
      if (item !== photo) await findSurfaces(config, from)
      const person = item === photo ? mask : await outlineOf(config, from, ready)
      const directions = await withFile(editFile.surfaces(from.surfaces), (address) => pixels(address))
      return { kind: 'light', blob: await toPhoto(relight(await pixels(full), directions, person, light)) }
    })
    setLight(NO_LIGHT); setChosen(undefined)
  }
  return (
    <Panel title={t('布光')} hint={t('按照片中每个表面的方向计算，像在影棚里加灯。人物的像素不会重新绘制。')}
      action={<Apply label={t('应用光线')} reason={!canRead && !surfaces ? t('需要 ComfyUI 与 MoGe 2。') : !surfaces ? t('正在读取表面…') : light === NO_LIGHT ? t('请选择一种光，或移动灯。') : undefined} all={canRead ? { count: photos.length, onClick: () => apply(true) } : undefined} onClick={() => apply(false)} />}>
      {canRead && !surfaces && <Wait>{t('正在读取表面…')}</Wait>}
      <div className="grid grid-cols-4 gap-2">{LIGHT_LOOKS.map((look) => <DrawnTile key={look.id} picture={looks[look.id] ?? small} name={t(look.label)} picked={chosen === look.id} onPick={() => { setChosen(look.id); setLight(look.light) }} />)}</div>
      <div className="space-y-3">
        <Heading>{t('灯（从上方看）')}</Heading>
        <LampPlan lamps={light.lamps} picked={lamp?.id} onPick={setPicked} onMove={(id, side, height) => changeLamp(id, { side, height })} />
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">{t('添加一盏灯，然后拖到人物前面、旁边或身后。')}</p>
          <div className="flex flex-wrap gap-1.5">{LAMP_PLACES.map((place) => <Button key={place.id} size="sm" variant="outline" className="min-h-9 rounded-full" disabled={light.lamps.length >= MOST_LAMPS} onClick={() => add(place)}><PlusIcon />{t(place.label)}</Button>)}</div>
        </div>
        {lamp && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="size-4 rounded-full border border-border" style={{ background: lamp.color }} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{t('灯 {n}', { n: light.lamps.indexOf(lamp) + 1 })}</span>
              <Button size="icon" variant="ghost" className="size-9" aria-label={t('移除灯 {n}', { n: light.lamps.indexOf(lamp) + 1 })} title={t('移除')} onClick={() => change({ lamps: light.lamps.filter(({ id }) => id !== lamp.id) })}><Trash2Icon /></Button>
            </div>
            <Percent label={t('亮度')} value={lamp.power} max={250} onChange={(power) => changeLamp(lamp.id, { power })} />
            <Percent label={t('绕人物')} value={lamp.side} min={-180} max={180} unit="°" onChange={(side) => changeLamp(lamp.id, { side })} />
            <Percent label={t('高度')} value={lamp.height} min={-30} max={90} unit="°" onChange={(height) => changeLamp(lamp.id, { height })} />
            <Percent label={t('柔和度')} value={lamp.soft} onChange={(soft) => changeLamp(lamp.id, { soft })} />
            <Color label={t('颜色')} value={lamp.color} onChange={(color) => changeLamp(lamp.id, { color })} />
          </div>
        )}
      </div>
      <div>
        <Heading>{t('照片里原有的光')}</Heading>
        <Percent label={t('人物')} value={light.person} max={150} onChange={(person) => change({ person })} />
        <Percent label={t('背景')} value={light.place} max={150} onChange={(place) => change({ place })} />
        <Percent label={t('背景色片')} value={light.placeTint} onChange={(placeTint) => change({ placeTint })} />
        {light.placeTint > 0 && <Color label={t('颜色')} value={light.placeColor} onChange={(placeColor) => change({ placeColor })} />}
      </div>
      <div>
        <Heading>{t('来自布光解析')}</Heading>
        <div className="grid grid-cols-4 gap-2">
          {library.map(({ id, name, reading }) => (
            <button key={id} type="button" aria-pressed={chosen === id} title={name} onClick={() => { setChosen(id); setLight(fromReading(reading)) }} className="min-w-0 outline-none focus-visible:ring-3 focus-visible:ring-ring">
              <LightBall light={reading} className={cn('w-full rounded-xl', chosen === id && 'ring-4 ring-primary')} /><span className="mt-1 block truncate text-xs">{name}</span>
            </button>
          ))}
        </div>
      </div>
      {light !== NO_LIGHT && <Button size="sm" variant="ghost" onClick={() => { setLight(NO_LIGHT); setChosen(undefined) }}>{t('重置')}</Button>}
    </Panel>
  )
}
