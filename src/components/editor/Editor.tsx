import { DownloadIcon, LoaderCircleIcon, Maximize2Icon, Minimize2Icon, Redo2Icon, RefreshCwIcon, SunMediumIcon, Undo2Icon, XIcon } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useShownTool } from '@/components/common/useShownTool'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type EditPhoto, type EditStep, redoTo, stepOf, undoTo } from '@/lib/editSteps'
import { cn } from '@/lib/utils'
import type { CutPhoto } from '@/services/swapPlace'
import { cancelJob, changePlace, copyStep, downloadStep, editFile, type EditorState, editWork, findPerson, openStep, patchEditor, readCut, tunePlace, useEditImage, useEditJobs } from '@/store/editorStore'
import { useMyScenes } from '@/store/photoshootStore'
import { useSpaceWork } from '@/store/spaceWork'
import type { ApiConfig } from '@/types/gallery'
import { DropArea } from './DropArea'
import { type Brush, type CanvasMode, EditorCanvas } from './EditorCanvas'
import { EditorMenu } from './EditorMenu'
import { COMMAND, isTyping } from './keys'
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

export function Editor({ config, state, photo, ready, notice }: { config: ApiConfig; state: EditorState; photo: EditPhoto; ready: boolean; notice?: ReactNode }) {
  const step = stepOf(photo)
  const { state: scenes } = useMyScenes()
  const jobs = useEditJobs(), mine = jobs.filter(({ photoId }) => photoId === photo.id)
  const url = useEditImage(editFile.image(step.id), step.version), before = useEditImage(editFile.image(photo.steps[0].id)), glow = useEditImage(editFile.thumb(step.id), step.version)
  const { cut, busy: cutting } = useCut(config, step, state.nobody.includes(step.cut), ready)
  const pad = useMemo(() => new MaskPad(step.width, step.height), [photo.id, step.width, step.height]) // eslint-disable-line react-hooks/exhaustive-deps
  const [brush, setBrush] = useState<Brush>({ size: 0.05, erase: false })
  const [mode, setMode] = useState<CanvasMode>('move')
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null)
  const [handlers, setHandlers] = useState<Parameters<ToolProps['setHandlers']>[0]>({})
  const [large, setLarge] = useState(false)
  const rail = useShownTool(state.tool)
  const { view: ToolView } = TOOLS.find(({ id }) => id === state.tool)!
  const undo = undoTo(photo), redo = redoTo(photo)
  const open = useCallback((id?: string) => { if (id) void openStep(photo.id, id) }, [photo.id])

  const key = useEffectEvent((event: KeyboardEvent) => {
    if (isTyping(event.target) || event.altKey) return
    const command = event.metaKey || event.ctrlKey, name = event.key.toLowerCase()
    if (command) {
      if (name === 'z') {
        event.preventDefault()
        if (event.shiftKey) open(redo)
        else if (mode === 'brush' && pad.canUndo) pad.undo()
        else open(undo)
      } else if (name === 's') { event.preventDefault(); void downloadStep(photo, step) }
      else if (name === 'enter') { event.preventDefault(); document.querySelector<HTMLButtonElement>('.photo-stage [data-apply]')?.click() }
      // Marked text on the page is copied as always.
      else if (name === 'c' && !window.getSelection()?.toString()) { event.preventDefault(); void copyStep(step) }
      return
    }
    const tool = TOOLS.find(({ key }) => key.toLowerCase() === name)
    if (tool) void patchEditor({ tool: tool.id })
    else if (name === 'f') setLarge(!large)
    else if (name === 'escape' && large) setLarge(false)
    else if (mode === 'brush' && name === 'x') setBrush({ ...brush, erase: !brush.erase })
    else if (mode === 'brush' && (name === '[' || name === ']')) setBrush({ ...brush, size: Math.min(0.25, Math.max(0.008, brush.size * (name === ']' ? 1.2 : 1 / 1.2))) })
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
    <DropArea config={config} className={large ? 'fixed inset-0 z-40 overflow-y-auto' : 'rounded-2xl'}>
      {!state.plain && glow && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[70dvh] overflow-hidden [mask-image:linear-gradient(black_55%,transparent)] @3xl:h-full @3xl:[mask-image:none]"><img key={glow} src={glow} alt="" className="stage-glow" /></div>}
      <div className={cn('flex min-w-0 flex-col gap-2.5 p-2.5', large ? 'min-h-full @3xl:h-full' : '@3xl:h-[max(35rem,calc(100dvh-5rem))]')}>
        {notice}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-60"><PhotoStrip config={config} photos={state.photos} active={photo.id} jobs={jobs} /></div>
          <div className="flex flex-wrap items-center gap-1">
            {place && step.from && <PlaceLight key={step.id} photo={photo} step={{ ...step, place }} />}
            {place && step.from && ready && (place.plan.from !== 'scene' || scene) && <Button variant="ghost" className="min-h-10 bg-background" onClick={again}><RefreshCwIcon />{t('再来一张')}</Button>}
            <Button variant="ghost" size="icon" className="size-10" disabled={!undo} aria-label={t('撤销')} title={`${t('撤销')} (${COMMAND}Z)`} onClick={() => open(undo)}><Undo2Icon /></Button>
            <Button variant="ghost" size="icon" className="size-10" disabled={!redo} aria-label={t('重做')} title={`${t('重做')} (${COMMAND}⇧Z)`} onClick={() => open(redo)}><Redo2Icon /></Button>
            <Button variant="ghost" size="icon" className="size-10" aria-pressed={large} aria-label={large ? t('退出全屏') : t('全屏')} title={`${large ? t('退出全屏') : t('全屏')} (F)`} onClick={() => setLarge(!large)}>{large ? <Minimize2Icon /> : <Maximize2Icon />}</Button>
            <EditorMenu config={config} photos={state.photos} photo={photo} step={step} plain={Boolean(state.plain)} />
            <Button variant="ghost" className="ml-1 min-h-10 bg-white/90 px-4 text-black hover:bg-white hover:text-black" title={`${t('下载原尺寸')} (${COMMAND}S)`} onClick={() => void downloadStep(photo, step)}><DownloadIcon />{t('下载')}</Button>
          </div>
        </div>
        <div className="grid min-w-0 gap-2.5 @3xl:min-h-0 @3xl:flex-1 @3xl:grid-cols-[4.5rem_minmax(0,1fr)_20rem] @6xl:grid-cols-[4.5rem_minmax(0,1fr)_23rem]">
          <nav ref={rail} aria-label={t('工具')} className="scroll-quiet order-2 flex min-w-0 gap-1 overflow-x-auto rounded-2xl bg-(--panel) p-1.5 @3xl:order-none @3xl:flex-col @3xl:self-start @3xl:overflow-y-auto @3xl:max-h-full">
            {TOOLS.map(({ id, label, note, icon: Icon, key: letter }) => (
              <button key={id} type="button" aria-pressed={state.tool === id} title={`${t(note)} (${letter})`} onClick={() => void patchEditor({ tool: id })}
                className={cn('flex min-h-14 min-w-[4.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.6875rem] font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset @3xl:min-w-0', state.tool === id ? 'bg-primary/18 text-primary' : 'text-muted-foreground hover:bg-background hover:text-foreground')}>
                <Icon className="size-5" strokeWidth={1.75} />{t(label)}
              </button>
            ))}
          </nav>
          <div className="contents min-h-0 min-w-0 flex-col gap-2 @3xl:flex">
            <EditorCanvas key={photo.id} className="sticky top-0 z-20 order-1 h-[48dvh] bg-(--stage) @3xl:relative @3xl:z-auto @3xl:order-none @3xl:h-auto @3xl:flex-1 @3xl:bg-transparent" url={url} before={before} width={preview?.width ?? step.width} height={preview?.height ?? step.height} preview={preview} mode={mode} brush={brush} pad={pad} showMask={mode === 'brush'} {...handlers}>
              {(mine.length > 0 || cutting) && (
                <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-wrap justify-center gap-2 px-2 text-sm text-white" role="status">
                  {mine.length > 0 && <span className="flex max-w-full items-center gap-2 rounded-full bg-black/75 py-1 pr-1 pl-3.5 shadow-lg"><LoaderCircleIcon className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" /><span className="truncate">{mine[0].name}</span>{mine.length > 1 && <span className="shrink-0 text-white/70">{t('还有 {n} 个', { n: mine.length - 1 })}</span>}
                    <button type="button" aria-label={t('取消：{name}', { name: mine[0].name })} title={t('取消')} onClick={() => cancelJob(mine[0].id)} className="pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-full outline-none hover:bg-white/15 focus-visible:ring-3 focus-visible:ring-ring"><XIcon className="size-4" /></button></span>}
                  {cutting && <span className="flex min-h-10 items-center gap-2 rounded-full bg-black/75 px-3.5 shadow-lg"><LoaderCircleIcon className="size-4 animate-spin text-primary motion-reduce:animate-none" />{t('正在抠出人物…')}</span>}
                </div>
              )}
              {preview && <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">{t('预览')}</span>}
            </EditorCanvas>
            <div className="order-4 min-w-0 @3xl:order-none"><HistoryStrip photo={photo} jobs={mine} /></div>
          </div>
          <div className="order-3 flex min-h-0 min-w-0 flex-col rounded-2xl bg-(--panel) @3xl:order-none">
            <ToolView key={`${state.tool}|${photo.id}`} config={config} photo={photo} photos={state.photos} step={step} url={url} cut={cut} ready={ready} pad={pad} brush={brush} setBrush={setBrush} setMode={setMode} setPreview={setPreview} setHandlers={setHandlers} />
          </div>
        </div>
      </div>
    </DropArea>
  )
}
