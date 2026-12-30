import { LoaderCircleIcon, TriangleAlertIcon, XIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { PicturePicker } from '@/components/light/PicturePicker'
import { t } from '@/i18n'
import { type EditPhoto, type EditStep, stepOf } from '@/lib/editSteps'
import { NO_ADJUST, SAME_PERSON } from '@/lib/swapPlan'
import { cn } from '@/lib/utils'
import { addFromUrl, cancelJob, editFile, type EditJob, openStep, patchEditor, removePhoto, removeStep, useEditImage } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'

const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="absolute top-0.5 right-0.5 flex size-6 items-center justify-center rounded-full bg-black/65 text-white outline-none hover:bg-black focus-visible:ring-3 focus-visible:ring-ring"><XIcon className="size-3.5" /></button>
)

function PhotoThumb({ photo, picked, busy }: { photo: EditPhoto; picked: boolean; busy: boolean }) {
  const { id, version } = stepOf(photo)
  const url = useEditImage(editFile.thumb(id), version)
  return (
    <div className="relative shrink-0">
      <button type="button" aria-label={t('打开：{name}', { name: photo.name })} title={photo.name} aria-pressed={picked} onClick={() => void patchEditor({ active: photo.id, ...(!picked && { adjust: NO_ADJUST }) })} className={cn('block size-12 overflow-hidden rounded-lg bg-background transition outline-none focus-visible:ring-3 focus-visible:ring-ring', picked ? 'ring-2 ring-primary ring-offset-2 ring-offset-transparent' : 'opacity-60 hover:opacity-100')}>
        {url && <img src={url} alt="" className="h-full w-full object-cover" />}
      </button>
      {busy && <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 text-white"><LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" /></span>}
      {picked && !busy && <Remove label={t('移除：{name}', { name: photo.name })} onClick={() => { if (photo.steps.length === 1 || window.confirm(t('移除这张照片和它的 {n} 个步骤？', { n: photo.steps.length }))) void removePhoto(photo.id) }} />}
    </div>
  )
}

export function PhotoStrip({ config, photos, active, jobs }: { config: ApiConfig; photos: EditPhoto[]; active: string; jobs: EditJob[] }) {
  return (
    <div className="scroll-quiet flex min-w-0 items-center gap-2 overflow-x-auto p-1 [&_button.border-dashed]:size-12 [&_button.border-dashed]:rounded-lg">
      <PhotoDrop small large label={t('点击或拖入照片，可多选')} fallbackName={t('照片')} onAdd={({ name, url }) => addFromUrl(config, name, url)} />
      {photos.map((photo) => <PhotoThumb key={photo.id} photo={photo} picked={photo.id === active} busy={jobs.some(({ photoId }) => photoId === photo.id)} />)}
      <span className="shrink-0"><PicturePicker dark onPick={({ name, url }) => void addFromUrl(config, name, url)} /></span>
    </div>
  )
}

function StepThumb({ photo, step, picked, first }: { photo: EditPhoto; step: EditStep; picked: boolean; first: boolean }) {
  const url = useEditImage(editFile.thumb(step.id), step.version)
  const tile = useRef<HTMLDivElement>(null)
  useEffect(() => { if (picked) tile.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [picked])
  const doubtful = step.place && step.place.same < SAME_PERSON
  return (
    <div ref={tile} className="group relative w-16 shrink-0">
      <button type="button" aria-label={t('打开：{name}', { name: step.name })} title={step.name} aria-pressed={picked} onClick={() => void openStep(photo.id, step.id)} className="block w-full rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
        <span className={cn('block h-16 overflow-hidden rounded-lg bg-background transition', picked ? 'ring-2 ring-primary' : 'opacity-75 group-hover:opacity-100')}>{url && <img src={url} alt="" className="h-full w-full object-cover" />}</span>
        <span className={cn('mt-1 block truncate text-xs', !picked && 'text-muted-foreground')}>{step.name}</span>
      </button>
      {doubtful && <span title={t('模型移动了人物，请检查轮廓边缘。')} className="absolute top-1 left-1 flex size-6 items-center justify-center rounded-full bg-amber-500 text-black"><TriangleAlertIcon className="size-3.5" /></span>}
      {picked && !first && <Remove label={t('删除步骤：{name}', { name: step.name })} onClick={() => void removeStep(photo.id, step.id)} />}
    </div>
  )
}

/** Every step as a picture. Going back and changing something else keeps the others. */
export function HistoryStrip({ photo, jobs }: { photo: EditPhoto; jobs: EditJob[] }) {
  return (
    <div role="group" aria-label={t('步骤')} className="scroll-quiet flex min-w-0 gap-2 overflow-x-auto p-1 @3xl:justify-center-safe">
      {photo.steps.map((step, i) => <StepThumb key={step.id} photo={photo} step={step} first={i === 0} picked={step.id === stepOf(photo).id} />)}
      {jobs.map((job) => (
        <div key={job.id} role="status" aria-label={t('正在处理：{name}', { name: job.name })} className="relative w-16 shrink-0">
          <span className="flex h-16 items-center justify-center rounded-lg bg-background text-primary"><LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" /></span>
          <Remove label={t('取消：{name}', { name: job.name })} onClick={() => cancelJob(job.id)} />
          <span className="mt-1 block truncate text-xs text-muted-foreground">{job.name}</span>
        </div>
      ))}
    </div>
  )
}
