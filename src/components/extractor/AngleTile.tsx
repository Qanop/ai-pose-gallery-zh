import { CheckIcon, LoaderCircleIcon, PlusIcon } from 'lucide-react'
import type { JobState } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { t, term } from '@/i18n'
import { type Angle, chosenImage, MORE_OPTIONS, type MyPose } from '@/lib/poseAngles'
import { cn } from '@/lib/utils'
import { chooseAngle } from '@/store/photoshootStore'

interface TileProps {
  pose: MyPose
  angle: Angle
  pending: JobState[]
  inGroup: boolean
  canGenerate: boolean
  /** Angles come from a 3D body, so the angle of the photo can have other options too. */
  inSpace: boolean
  onMore: (count: number) => void
  onAdd: () => void
  onZoom: (url: string) => void
}

/** One angle of a saved pose with its other options. */
export function AngleTile({ pose, angle, pending, inGroup, canGenerate, inSpace, onMore, onAdd, onZoom }: TileProps) {
  const options = pose.angles[angle]?.options ?? []
  const image = chosenImage(pose, angle)
  const name = term(angle)
  const own = angle === pose.own
  const waiting = (state: JobState) => (state === 'active' ? t('生成中…') : state === 'failed' ? t('失败') : t('排队中'))
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-1 text-xs"><span className="font-medium">{name}</span>{own && <span className="truncate text-muted-foreground">{t('来自照片')}</span>}</div>
      <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-white">
        {image ? (
          <>
            <button type="button" aria-label={t('放大：{name}', { name })} onClick={() => onZoom(image.url)} className="block h-full w-full cursor-zoom-in"><img src={image.url} alt={`${pose.name} · ${name}`} className="h-full w-full object-contain" /></button>
            <button type="button" disabled={inGroup} aria-label={inGroup ? t('已在选组中') : t('加入选组：{name}', { name })} title={inGroup ? t('已在选组中') : t('加入选组：{name}', { name })} onClick={onAdd} className={cn('absolute top-1 right-1 flex size-9 items-center justify-center rounded-full text-white', inGroup ? 'bg-emerald-600' : 'bg-black/65 hover:bg-black')}>
              {inGroup ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
            </button>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-muted px-2 text-center text-xs text-muted-foreground">
            {pending[0] === 'active' && <LoaderCircleIcon className="size-5 animate-spin motion-reduce:animate-none" />}
            {pending.length ? waiting(pending[0]) : t('还没有图片')}
          </div>
        )}
      </div>
      {options.length > 0 && options.length + pending.length > 1 && (
        <div role="group" aria-label={t('{name}的备选', { name })} className="grid grid-cols-3 gap-1">
          {options.map((option, i) => {
            const chosen = option.id === image?.id
            return (
              <button key={option.id} type="button" aria-pressed={chosen} aria-label={t('选用备选 {n}', { n: i + 1 })} onClick={() => void chooseAngle(pose, angle, option.id)} className={cn('relative aspect-3/4 overflow-hidden rounded-md bg-white ring-2', chosen ? 'ring-primary' : 'ring-border hover:ring-muted-foreground')}>
                <img src={option.url} alt="" className="h-full w-full object-contain" />
                {chosen && <CheckIcon className="absolute right-0.5 bottom-0.5 size-3.5 rounded-full bg-primary p-0.5 text-primary-foreground" />}
              </button>
            )
          })}
          {pending.map((state, i) => (
            <div key={`pending-${i}`} role="status" aria-label={waiting(state)} title={waiting(state)} className="flex aspect-3/4 items-center justify-center rounded-md bg-muted text-muted-foreground">
              {state === 'active' ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : state === 'failed' ? '!' : '…'}
            </div>
          ))}
        </div>
      )}
      {(!own || inSpace) && (
        <Button size="sm" variant="ghost" className="mt-auto h-auto min-h-9 bg-background text-xs whitespace-normal" disabled={!canGenerate || pending.length > 0} onClick={() => onMore(options.length ? MORE_OPTIONS : 1)}>
          {!options.length ? t('生成这个角度') : options.length === 1 ? t('显示另外 {n} 个备选', { n: MORE_OPTIONS }) : t('再来 {n} 个', { n: MORE_OPTIONS })}
        </Button>
      )}
    </li>
  )
}
