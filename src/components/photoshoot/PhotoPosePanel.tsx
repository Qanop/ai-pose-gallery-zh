import { CheckIcon, ImagePlusIcon, LoaderCircleIcon, SparklesIcon, Trash2Icon, ZoomInIcon } from 'lucide-react'
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { activeSet, addPoses, createSet, customPose, depthJob, photoAspect, type PosePhoto, PROPOSAL_COUNTS, proposalJobs } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { fileToDataUrl, loadImage } from '@/services/aiShared'
import { updatePhotoshoot, updatePosePhotos, usePosePhotos } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import { useQueue } from './useQueue'

export function PhotoPosePanel({ canGenerate, onZoom }: { canGenerate: boolean; onZoom: (url: string) => void }) {
  const { apiConfig, enqueueJobs } = useStudio()
  const { state: photos, loaded } = usePosePhotos()
  const [count, setCount] = useState<number>(9)
  const [reading, setReading] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const addFiles = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (!images.length) return
    setReading(true)
    try {
      for (const file of images) {
        const url = await fileToDataUrl(file)
        const { width, height } = await loadImage(url)
        const photo: PosePhoto = { id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, '') || t('照片'), url, aspect: photoAspect(width, height), proposals: [] }
        await updatePosePhotos((state) => [...state, photo])
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('图片读取失败'))
    } finally {
      setReading(false)
    }
  }

  const untouched = photos.filter((photo) => !photo.proposals.length)

  return (
    <Section
      title={t('3. 从照片重建姿势')}
      desc={t('上传姿势照片，生成多张白模候选，选出最接近照片的加入选组，随后自动生成对应深度图。照片会发送给当前的生图服务。')}
      className="@lg/section:grid-cols-1"
      actions={
        <>
          <Select value={String(count)} onValueChange={(value) => setCount(Number(value))}>
            <SelectTrigger aria-label={t('每张照片的候选数')} className="bg-background"><SelectValue /></SelectTrigger>
            <SelectContent>{PROPOSAL_COUNTS.map((n) => <SelectItem key={n} value={String(n)}>{t('{n} 张候选', { n })}</SelectItem>)}</SelectContent>
          </Select>
          {untouched.length > 1 && (
            <Button size="sm" disabled={!canGenerate} onClick={() => enqueueJobs(untouched.flatMap((photo) => proposalJobs(photo, count, apiConfig)))}>
              <SparklesIcon />{t('全部生成（{n} 次请求）', { n: untouched.length * count })}
            </Button>
          )}
        </>
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label={t('上传姿势照片')}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(e.target.files || [])
          e.target.value = ''
          void addFiles(files)
        }}
      />
      <button
        type="button"
        disabled={!loaded || reading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e: DragEvent<HTMLButtonElement>) => {
          e.preventDefault()
          void addFiles(Array.from(e.dataTransfer.files))
        }}
        className="flex min-h-20 items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 text-sm text-muted-foreground transition hover:border-primary hover:text-foreground"
      >
        {reading ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <ImagePlusIcon className="size-4" />}
        {t('点击或拖入姿势照片，可多选')}
      </button>

      {photos.map((photo) => <PhotoCard key={photo.id} photo={photo} count={count} canGenerate={canGenerate} onZoom={onZoom} />)}
    </Section>
  )
}

function PhotoCard({ photo, count, canGenerate, onZoom }: { photo: PosePhoto; count: number; canGenerate: boolean; onZoom: (url: string) => void }) {
  const { apiConfig, enqueueJobs } = useStudio()
  const { statesOf } = useQueue()
  const [selected, setSelected] = useState<string[]>([])
  const pending = statesOf((target) => target.kind === 'proposal' && target.photoId === photo.id)
  const chosen = photo.proposals.filter((proposal) => selected.includes(proposal.id) && !proposal.added)

  const addChosen = async () => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const poses = chosen.map((proposal, i) => {
      const number = earlier + i + 1
      return customPose(proposal.id, number === 1 ? photo.name : `${photo.name} ${number}`, proposal.url)
    })
    let setId = ''
    await updatePhotoshoot((state) => {
      const base = activeSet(state) ? state : createSet(state, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
      setId = activeSet(base)!.id
      return addPoses(base, setId, poses)
    })
    await updatePosePhotos((state) => state.map((item) => item.id === photo.id
      ? { ...item, proposals: item.proposals.map((proposal) => (selected.includes(proposal.id) ? { ...proposal, added: true } : proposal)) } : item))
    setSelected([])
    // The mannequin is usable at once; its depth map follows through the queue.
    enqueueJobs(poses.map((pose) => depthJob(setId, pose, photo.aspect, apiConfig)))
  }

  return (
    <div className="grid min-w-0 gap-3 rounded-2xl bg-background p-3 @xl/section:grid-cols-[180px_minmax(0,1fr)]">
      <div className="flex min-w-0 gap-3 @xl/section:flex-col">
        <button type="button" aria-label={t('放大：{name}', { name: photo.name })} onClick={() => onZoom(photo.url)} className="w-28 shrink-0 cursor-zoom-in overflow-hidden rounded-xl bg-muted @xl/section:w-full">
          <img src={photo.url} alt={t('原照片：{name}', { name: photo.name })} className="max-h-64 w-full object-contain" />
        </button>
        <div className="min-w-0 space-y-2">
          <div className="truncate text-sm font-medium" title={photo.name}>{photo.name}</div>
          <Button size="sm" variant={photo.proposals.length ? 'outline' : 'default'} disabled={!canGenerate || pending.length > 0} onClick={() => enqueueJobs(proposalJobs(photo, count, apiConfig))}>
            <SparklesIcon />{photo.proposals.length ? t('再生成 {n} 张', { n: count }) : t('生成 {n} 张候选', { n: count })}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending.length > 0} onClick={() => void updatePosePhotos((state) => state.filter((item) => item.id !== photo.id))}>
            <Trash2Icon />{t('移除照片')}
          </Button>
        </div>
      </div>

      <div className="min-w-0 space-y-3">
        {photo.proposals.length + pending.length > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {photo.proposals.map((proposal, i) => {
              const isSelected = proposal.added || selected.includes(proposal.id)
              return (
                <div key={proposal.id} className={cn('relative overflow-hidden rounded-xl bg-white ring-2 transition', proposal.added ? 'ring-emerald-600' : isSelected ? 'ring-primary' : 'ring-border')}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={t('选择候选 {n}', { n: i + 1 })}
                    disabled={proposal.added}
                    onClick={() => setSelected((ids) => (ids.includes(proposal.id) ? ids.filter((id) => id !== proposal.id) : [...ids, proposal.id]))}
                    className="block aspect-3/4 w-full"
                  >
                    <img src={proposal.url} alt={t('白模候选 {n}', { n: i + 1 })} className="h-full w-full object-contain" />
                  </button>
                  {isSelected && <span className={cn('pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full p-1 text-[10px] font-semibold', proposal.added ? 'bg-emerald-600 text-white' : 'bg-primary text-primary-foreground')}><CheckIcon className="size-3" />{proposal.added && <span className="pr-1">{t('已加入')}</span>}</span>}
                  <button type="button" aria-label={t('放大候选 {n}', { n: i + 1 })} onClick={() => onZoom(proposal.url)} className="absolute right-1.5 bottom-1.5 rounded-full bg-black/65 p-1.5 text-white hover:bg-black"><ZoomInIcon className="size-3" /></button>
                </div>
              )
            })}
            {pending.map((state, i) => (
              <div key={`pending-${i}`} className="flex aspect-3/4 flex-col items-center justify-center gap-1.5 rounded-xl bg-muted text-xs text-muted-foreground">
                {state === 'active' && <LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" />}
                {state === 'active' ? t('生成中…') : state === 'failed' ? t('失败') : t('排队中')}
              </div>
            ))}
          </div>
        ) : (
          <p className="flex min-h-32 items-center justify-center rounded-xl bg-muted px-4 text-center text-sm text-muted-foreground">{t('还没有候选。生成后在这里对照照片挑选。')}</p>
        )}
        {photo.proposals.length > 0 && (
          <Button disabled={!chosen.length} onClick={() => void addChosen()}>
            <CheckIcon />{chosen.length ? t('加入选组并生成深度图（{n}）', { n: chosen.length }) : t('选出最接近照片的候选')}
          </Button>
        )}
      </div>
    </div>
  )
}
