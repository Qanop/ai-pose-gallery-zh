import { Link } from '@tanstack/react-router'
import { CameraIcon, CheckIcon, LoaderCircleIcon, ScanTextIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { DEFAULT_LIGHT, type Gear, lightGuide, lightPattern, type LightReading, type LightSetup, mainSide, patternText, SOURCES, sourceText } from '@/lib/lightSetup'
import { activeSet, groupLight } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { lightKey, patchLightSetup, readLightOf, updateLightSetups } from '@/store/lightStore'
import { setGroupLight, usePhotoshoot } from '@/store/photoshootStore'
import { useSpaceWork } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'
import { LightDiagram } from './LightDiagram'
import { PhotoFix } from './PhotoFix'
import { PicturePicker } from './PicturePicker'

interface Choice { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }

const near = (value: number, list: number[]) => String(list.reduce((best, item) => (Math.abs(((item - value + 540) % 360) - 180) < Math.abs(((best - value + 540) % 360) - 180) ? item : best)))
const SIDES = [0, 30, 45, 60, 90, 120, 150, 180, -150, -120, -90, -60, -45, -30]
const HEIGHTS = [-30, 0, 15, 30, 45, 60]

function choices(light: LightReading, change: (next: Partial<LightReading>) => void): Choice[] {
  const direction = (deg: number) => (deg === 0 ? t('正前方') : deg === 180 ? t('正后方') : deg > 0 ? t('右侧 {deg}°', { deg }) : t('左侧 {deg}°', { deg: -deg }))
  return [
    { label: t('光源'), value: light.source, options: SOURCES.map((id) => [id, sourceText(id)]), onChange: (source) => change({ source: source as LightReading['source'] }) },
    { label: t('软硬'), value: light.hard ? 'hard' : 'soft', options: [['soft', t('柔光')], ['hard', t('硬光')]], onChange: (value) => change({ hard: value === 'hard' }) },
    { label: t('照到脸上的方向'), value: near(light.side, SIDES), options: SIDES.map((deg) => [String(deg), direction(deg)]), onChange: (value) => change({ side: Number(value), even: false }) },
    { label: t('照到脸上的高度'), value: near(light.height, HEIGHTS), options: HEIGHTS.map((deg) => [String(deg), deg < 0 ? t('低于眼睛') : deg === 0 ? t('与眼睛同高') : t('高于眼睛 {deg}°', { deg })]), onChange: (value) => change({ height: Number(value), even: false }) },
    { label: t('身后的光'), value: light.back, options: [['none', t('无')], ['left', t('左侧')], ['right', t('右侧')], ['both', t('两侧')]], onChange: (value) => change({ back: value as LightReading['back'] }) },
    { label: t('背景的亮度'), value: light.backdrop, options: [['bright', t('比人物亮')], ['middle', t('相近')], ['dark', t('比人物暗')]], onChange: (value) => change({ backdrop: value as LightReading['backdrop'] }) },
  ]
}

interface Props {
  setup: LightSetup
  config: ApiConfig
  canRead: boolean
  gear: Gear
  onZoom: OpenZoom
}

/** One photo with its light: what it is, how to build it, and an own photo brought close to it. */
export function LightCard({ setup, config, canRead, gear, onZoom }: Props) {
  const work = useSpaceWork()
  const [editing, setEditing] = useState(false)
  const group = activeSet(usePhotoshoot().state)
  const inBurst = group?.light?.id === setup.id
  const reading = Boolean(work[lightKey(setup.id, 'goal')])
  const light = setup.reading
  const pattern = light && patternText(lightPattern(light))
  const patch = (change: Partial<LightSetup>) => void patchLightSetup(setup.id, (item) => ({ ...item, ...change }))
  const addMine = async (url: string) => {
    await patchLightSetup(setup.id, (item) => ({ ...item, mine: { url, strength: 80 } }))
    void readLightOf(config, setup.id, 'mine', url)
  }

  return (
    <article className="grid min-w-0 gap-5 rounded-2xl bg-background p-3 sm:p-4">
      <div className="grid min-w-0 gap-4 @xl/section:grid-cols-[240px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-2">
          <button type="button" aria-label={t('放大：{name}', { name: setup.name })} onClick={() => onZoom(setup.url)} className="block w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
            <img src={setup.url} alt={setup.name} className="max-h-80 w-full object-contain" />
          </button>
          <Input value={setup.name} maxLength={80} className="h-8 px-2 text-sm" aria-label={t('布光名称')} onChange={(e) => patch({ name: e.target.value })} />
          <div className="flex flex-wrap gap-1.5">
            {canRead && <Button size="sm" variant="outline" disabled={reading} onClick={() => void readLightOf(config, setup.id, 'goal', setup.url)}>{reading ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <ScanTextIcon />}{reading ? t('正在解析光线…') : light ? t('重新解析') : t('解析光线')}</Button>}
            <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(t('删除布光「{name}」？此操作无法撤销。', { name: setup.name }))) void updateLightSetups((list) => list.filter((item) => item.id !== setup.id)) }}><Trash2Icon />{t('删除')}</Button>
          </div>
        </div>

        {light && pattern ? (
          <div className="grid min-w-0 content-start gap-4 @3xl/section:grid-cols-2">
            <div className="min-w-0 space-y-3">
              <div>
                <h3 className="text-lg font-semibold">{pattern.name}</h3>
                <p className="text-sm text-muted-foreground">{[sourceText(light.source), light.hard ? t('硬光') : t('柔光'), ...(light.mixed ? [t('冷暖混合')] : [])].join(' · ')}</p>
                <p className="mt-2 text-sm">{pattern.why}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant={inBurst ? 'secondary' : 'default'} aria-pressed={inBurst} title={inBurst ? t('点击取消使用') : t('当前选组的每一张都按这种光拍摄')} onClick={() => void setGroupLight(inBurst ? undefined : groupLight(setup))}>
                  {inBurst ? <CheckIcon /> : <CameraIcon />}{inBurst ? t('已用于「{name}」', { name: group?.name ?? '' }) : t('用于连拍')}
                </Button>
                {inBurst && <Button size="sm" variant="outline" asChild><Link to="/photoshoot">{t('前往写真连拍')}</Link></Button>}
                <Button size="sm" variant="outline" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? t('完成更正') : t('更正解析结果')}</Button>
              </div>
              {editing && (
                <div className="grid gap-2 @sm/section:grid-cols-2">
                  {choices(light, (next) => patch({ reading: { ...light, ...next } })).map(({ label, value, options, onChange }) => (
                    <label key={label} className="grid min-w-0 gap-1 text-xs text-muted-foreground">
                      {label}
                      <Select value={value} onValueChange={onChange}>
                        <SelectTrigger size="sm" className="w-full min-w-0" aria-label={label}><SelectValue /></SelectTrigger>
                        <SelectContent>{options.map(([id, text]) => <SelectItem key={id} value={id}>{text}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  ))}
                </div>
              )}
              {!light.measured && <p className="text-xs text-muted-foreground">{t('脸部不清楚或看不到，光的方向为估计值。请对照照片检查。')}</p>}
            </div>
            <LightDiagram key={mainSide(light)} light={light} />
          </div>
        ) : (
          <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
            {reading ? <><LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" />{t('正在解析光线…')}</> : (
              <>
                {canRead ? t('还没有解析。') : t('自动解析需要 ComfyUI 与 Qwen3-VL 模型，见 docs/comfyui-local.md。也可以自己填写。')}
                <Button size="sm" variant="outline" onClick={() => { patch({ reading: DEFAULT_LIGHT }); setEditing(true) }}>{t('自己填写')}</Button>
              </>
            )}
          </div>
        )}
      </div>

      {light && (
        <div>
          <h4 className="text-sm font-semibold">{t('怎样布置')}</h4>
          <ol className="mt-3 grid gap-3 @xl/section:grid-cols-2 @4xl/section:grid-cols-3">
            {lightGuide(light, gear).map(({ title, text }, i) => (
              <li key={title} className="min-w-0 rounded-xl bg-muted p-3">
                <div className="flex items-center gap-2 text-sm font-medium"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{i + 1}</span>{title}</div>
                {text.map((line) => <p key={line} className="mt-1.5 text-sm text-muted-foreground">{line}</p>)}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="border-t border-border pt-4">
        <h4 className="text-sm font-semibold">{t('修正我的照片')}</h4>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">{t('加入自己的照片，按这种效果计算修正，并说明哪些需要重拍。修正在浏览器中完成，不会改变人物。')}</p>
        {setup.mine ? <PhotoFix key={setup.mine.url.length} setup={setup} reading={Boolean(work[lightKey(setup.id, 'mine')])} /> : (
          <div className={cn('grid gap-2')}>
            <PhotoDrop large label={t('点击或拖入自己的照片')} fallbackName={t('照片')} onAdd={(photo) => addMine(photo.url)} />
            <div><PicturePicker onPick={({ url }) => void addMine(url)} /></div>
          </div>
        )}
      </div>
    </article>
  )
}
