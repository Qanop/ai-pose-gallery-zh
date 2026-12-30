import { DownloadIcon, LoaderCircleIcon, Maximize2Icon, Minimize2Icon, Redo2Icon, RefreshCwIcon, SunMediumIcon, Undo2Icon } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type EditPhoto, type EditStep, redoTo, stepOf, undoTo } from '@/lib/editSteps'
import { cn } from '@/lib/utils'
import type { CutPhoto } from '@/services/swapPlace'
import { changePlace, downloadStep, editFile, type EditorState, editWork, findPerson, openStep, patchEditor, readCut, tunePlace, useEditImage, useEditJobs } from '@/store/editorStore'
import { useMyScenes } from '@/store/photoshootStore'
import { useSpaceWork } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'
import { type Brush, type CanvasMode, EditorCanvas } from './EditorCanvas'
import { MaskPad } from './maskPad'
import { HistoryStrip, PhotoStrip } from './Strips'
import type { ToolProps } from './tool'
import { TOOLS } from './tools'

/** The person of this step. They are looked for when nobody did it before. */
function useCut(config: ApiConfig, step: EditStep, nobody: boolean, ready: boolean): { cut: CutPhoto | null | undefined; busy: boolean } {
  const busy = Boolean(useSpaceWork()[editWork.cut(step.cut)])
  const [found, setFound] = useState<{ name: string; cut: CutPhoto | null; ready: boolean }>()
  useEffect(() => {
    if (busy) return
    let current = true
    void readCut(step.cut).then((cut) => {
      if (!current) return
      if (cut || nobody || !ready) setFound({ name: step.cut, cut, ready })
      else if (found?.name === step.cut && found.ready) return
      else { setFound({ name: step.cut, cut: null, ready }); void findPerson(config, step) }
    }).catch(() => { if (current) setFound({ name: step.cut, cut: null, ready }) })
    return () => { current = false }
  }, [step.cut, busy, nobody, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  return { cut: busy || found?.name !== step.cut ? undefined : found.cut, busy }
}

/** How much of the light of the new place lies on the person. */
function PlaceLight({ photo, step }: { photo: EditPhoto; step: EditStep & { place: NonNullable<EditStep['place']> } }) {
  const [light, setLight] = useState(step.place.light)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(wait.current), [])
  const busy = Boolean(useSpaceWork()[editWork.tune(step.id)])
  return (
    <label className="flex min-h-10 items-center gap-2 rounded-lg bg-background px-3 text-sm" title={t('人物接受多少新环境的光与颜色')}>
      {busy ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <SunMediumIcon className="size-4" />}<span className="hidden @4xl:inline">{t('环境光')}</span>
      <input type="range" min={0} max={100} step={10} value={light} aria-label={t('人物接受多少新环境的光与颜色')} aria-valuetext={`${light}%`} className="w-20 accent-primary"
        onChange={(event) => { const next = Number(event.target.value); setLight(next); clearTimeout(wait.current); wait.current = setTimeout(() => void tunePlace(photo.id, step, next), 250) }} />
      <span className="w-9 text-right text-xs tabular-nums">{light}%</span>
    </label>
  )
}

export function Editor({ config, state, photo, ready }: { config: ApiConfig; state: EditorState; photo: EditPhoto; ready: boolean }) {
  const step = stepOf(photo)
  const { state: scenes } = useMyScenes()
  const jobs = useEditJobs(), mine = jobs.filter(({ photoId }) => photoId === photo.id)
  const url = useEditImage(editFile.image(step.id), step.version), before = useEditImage(editFile.image(photo.steps[0].id))
  const { cut, busy: cutting } = useCut(config, step, state.nobody.includes(step.cut), ready)
  const pad = useMemo(() => new MaskPad(step.width, step.height), [photo.id, step.width, step.height]) // eslint-disable-line react-hooks/exhaustive-deps
  const [brush, setBrush] = useState<Brush>({ size: 0.05, erase: false })
  const [mode, setMode] = useState<CanvasMode>('move')
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null)
  const [handlers, setHandlers] = useState<Parameters<ToolProps['setHandlers']>[0]>({})
  const [large, setLarge] = useState(false)
  const { view: ToolView } = TOOLS.find(({ id }) => id === state.tool)!
  const undo = undoTo(photo), redo = redoTo(photo)
  const open = useCallback((id?: string) => { if (id) void openStep(photo.id, id) }, [photo.id])

  const key = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement
    if (target.closest('input:not([type=range]), textarea, [contenteditable], [role=dialog]')) return
    const command = event.metaKey || event.ctrlKey
    if (command && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) open(redo)
      else if (mode === 'brush' && pad.canUndo) pad.undo()
      else open(undo)
    } else if (event.key === 'Escape' && large) setLarge(false)
    else if (!command && mode === 'brush' && (event.key === '[' || event.key === ']')) setBrush({ ...brush, size: Math.min(0.25, Math.max(0.008, brush.size * (event.key === ']' ? 1.2 : 1 / 1.2))) })
  })
  useEffect(() => { const listen = (event: KeyboardEvent) => key(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen) }, [])
  useEffect(() => { if (!large) return; const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = old } }, [large])

  const { place } = step
  const scene = place?.plan.from === 'scene' ? scenes.find(({ id }) => place.plan.from === 'scene' && id === place.plan.scene.id) : undefined
  const again = () => {
    if (!place || !step.from) return
    // From the picture before, so the new one opens when it is done.
    void openStep(photo.id, step.from)
    void changePlace(config, { ...photo, current: step.from }, place.plan, step.name, scene)
  }
  return (
    <section aria-label={t('照片编辑台')} className={cn('@container min-w-0', large ? 'fixed inset-0 z-40 overflow-y-auto bg-background p-2' : '')}>
      <div className={cn('flex min-w-0 flex-col gap-3 rounded-[22px] bg-muted p-2.5 @3xl:p-3', large && 'min-h-full @3xl:h-full')}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-60"><PhotoStrip config={config} photos={state.photos} active={photo.id} jobs={jobs} /></div>
          <div className="flex flex-wrap items-center gap-1.5">
            {place && step.from && <PlaceLight key={step.id} photo={photo} step={{ ...step, place }} />}
            {place && step.from && ready && (place.plan.from !== 'scene' || scene) && <Button variant="outline" className="min-h-10" onClick={again}><RefreshCwIcon />{t('再来一张')}</Button>}
            <Button variant="ghost" size="icon" className="size-10" disabled={!undo} aria-label={t('撤销')} title={t('撤销')} onClick={() => open(undo)}><Undo2Icon /></Button>
            <Button variant="ghost" size="icon" className="size-10" disabled={!redo} aria-label={t('重做')} title={t('重做')} onClick={() => open(redo)}><Redo2Icon /></Button>
            <Button variant="ghost" size="icon" className="size-10" aria-pressed={large} aria-label={large ? t('退出全屏') : t('全屏')} title={large ? t('退出全屏') : t('全屏')} onClick={() => setLarge(!large)}>{large ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
            <Button className="min-h-10" title={t('下载原尺寸')} onClick={() => void downloadStep(photo, step)}><DownloadIcon />{t('下载')}</Button>
          </div>
        </div>
        <div className={cn('grid min-w-0 gap-3 @3xl:grid-cols-[4.75rem_minmax(0,1fr)_21rem]', large ? '@3xl:min-h-0 @3xl:flex-1' : '@3xl:h-[max(560px,calc(100dvh-15rem))]')}>
          <nav aria-label={t('工具')} className="order-2 flex min-w-0 gap-1 overflow-x-auto @3xl:order-none @3xl:flex-col @3xl:overflow-y-auto">
            {TOOLS.map(({ id, label, note, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={state.tool === id} title={t(note)} onClick={() => void patchEditor({ tool: id })}
                className={cn('flex min-h-14 min-w-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset @3xl:min-w-0', state.tool === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-background hover:text-foreground')}>
                <Icon className="size-5" />{t(label)}
              </button>
            ))}
          </nav>
          <div className="contents min-h-0 min-w-0 flex-col gap-2 @3xl:flex">
            <EditorCanvas key={photo.id} className={cn('sticky z-10 order-1 h-[44dvh] bg-muted @3xl:relative @3xl:top-0 @3xl:order-none @3xl:h-auto @3xl:flex-1', large ? 'top-0' : 'top-14')} url={url} before={before} width={preview?.width ?? step.width} height={preview?.height ?? step.height} preview={preview} mode={mode} brush={brush} pad={pad} showMask={mode === 'brush'} {...handlers}>
              {(mine.length > 0 || cutting) && (
                <div className="pointer-events-none absolute inset-x-0 top-2 flex flex-wrap justify-center gap-2 px-2 text-xs text-white" role="status">
                  {mine.length > 0 && <span className="flex max-w-full items-center gap-2 rounded-full bg-black/70 px-3 py-1.5"><LoaderCircleIcon className="size-4 shrink-0 animate-spin motion-reduce:animate-none" /><span className="truncate">{mine[0].name}</span>{mine.length > 1 && <span className="shrink-0">{t('还有 {n} 个', { n: mine.length - 1 })}</span>}</span>}
                  {cutting && <span className="flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5"><LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />{t('正在抠出人物…')}</span>}
                </div>
              )}
              {preview && <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-xs text-white">{t('预览')}</span>}
            </EditorCanvas>
            <div className="order-4 min-w-0 @3xl:order-none"><HistoryStrip photo={photo} jobs={mine} /></div>
          </div>
          <div className="order-3 flex min-h-0 min-w-0 flex-col rounded-2xl bg-muted ring-1 ring-border @3xl:order-none">
            <ToolView key={`${state.tool}|${photo.id}`} config={config} photo={photo} step={step} url={url} cut={cut} ready={ready} pad={pad} brush={brush} setBrush={setBrush} setMode={setMode} setPreview={setPreview} setHandlers={setHandlers} />
          </div>
        </div>
      </div>
    </section>
  )
}
