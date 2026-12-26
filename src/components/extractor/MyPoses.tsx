import { CheckIcon, FolderPlusIcon, LoaderCircleIcon, PlusIcon, SparklesIcon, Trash2Icon } from 'lucide-react'
import { ANGLES } from '@/api/gallery'
import { Section } from '@/components/common/FormSection'
import { type JobState, useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t, term } from '@/i18n'
import { toast } from '@/lib/notifications'
import { activeSet, addPoses, createSet } from '@/lib/photoshoot'
import { type Angle, anglePoseId, anglePoses, chosenImage, missingAngles, MORE_OPTIONS, type MyPose } from '@/lib/poseAngles'
import { cn } from '@/lib/utils'
import { chooseAngle, updateMyPoses, updatePhotoshoot, useMyPoses, usePhotoshoot } from '@/store/photoshootStore'
import { useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { ExtractPanelProps } from './PosePanel'
import { angleKey, drawAngles } from './bodyAngles'
import { queueAngles } from './queueAngles'

type Props = Pick<ExtractPanelProps, 'canGenerate' | 'angleTemplateFor' | 'startAngles' | 'onZoom'>

export function MyPoses({ canGenerate, angleTemplateFor, startAngles, onZoom }: Props) {
  const { state: poses } = useMyPoses()
  const { state } = usePhotoshoot()
  const { statesOf } = useQueue()
  const { apiConfig } = useStudio()
  const inSpace = useSpaceModel(apiConfig, 'body')
  const work = useSpaceWork()
  const make = (pose: MyPose, angles: Angle[], count = 1) => void (inSpace ? drawAngles(apiConfig, [{ pose, angles }], count) : queueAngles([{ pose, angles }], startAngles, angleTemplateFor, count))
  const set = activeSet(state)
  if (!poses.length) return null

  const addToGroup = async (pose: MyPose, angles?: Angle[]) => {
    const items = anglePoses(pose, angles)
    await updatePhotoshoot((current) => {
      const base = activeSet(current) ? current : createSet(current, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
      return addPoses(base, activeSet(base)!.id, items)
    })
    toast.success(t('已加入选组：{name}', { name: pose.name }))
  }

  return (
    <Section
      title={t('我的姿势（{n}）', { n: poses.length })}
      desc={t('每个姿势有 5 个角度，每个角度先生成 1 张。不满意时再要 2 个备选，点选更好的一张即可替换，选组中的也会一起更换。')}
      className="@lg/section:grid-cols-1"
    >
      {poses.map((pose) => {
        const pendingOf = (angle: Angle): JobState[] => [
          ...Array.from({ length: work[angleKey(pose.id, angle)] ?? 0 }, () => 'active' as const),
          ...statesOf((target) => target.kind === 'angle' && target.poseId === pose.id && target.angle === angle),
        ]
        const inGroup = (angle: Angle) => Boolean(set?.poses.some((item) => item.id === anglePoseId(pose, angle)))
        const ready = ANGLES.filter((angle) => chosenImage(pose, angle))
        const toAdd = ready.filter((angle) => !inGroup(angle))
        const missing = missingAngles(pose).filter((angle) => !pendingOf(angle).length)
        const busy = ANGLES.some((angle) => pendingOf(angle).length > 0)
        return (
          <div key={pose.id} className="min-w-0 space-y-3 rounded-2xl bg-background p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={pose.name} maxLength={80} className="min-w-40 flex-1" aria-label={t('姿势名称')} onChange={(e) => { const name = e.target.value; void updateMyPoses((list) => list.map((item) => (item.id === pose.id ? { ...item, name } : item))) }} />
              {missing.length > 0 && (
                <Button size="sm" variant="outline" disabled={!canGenerate} onClick={() => make(pose, missing)}>
                  <SparklesIcon />{t('生成缺少的角度（{n}）', { n: missing.length })}
                </Button>
              )}
              <Button size="sm" disabled={!toAdd.length} onClick={() => void addToGroup(pose, toAdd)}>
                {toAdd.length ? <FolderPlusIcon /> : <CheckIcon />}{toAdd.length ? t('加入选组（{n} 个角度）', { n: toAdd.length }) : t('已在选组中')}
              </Button>
              <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={t('删除姿势：{name}', { name: pose.name })} onClick={() => { if (window.confirm(t('从「我的姿势」删除「{name}」及其全部角度？选组中的姿势会保留。', { name: pose.name }))) void updateMyPoses((list) => list.filter((item) => item.id !== pose.id)) }}><Trash2Icon /></Button>
            </div>
            <Input value={pose.description} maxLength={200} className="text-xs" aria-label={t('姿势描述：{name}', { name: pose.name })} placeholder={t('描述姿势，如：盘腿坐在地上')} onChange={(e) => { const description = e.target.value; void updateMyPoses((list) => list.map((item) => (item.id === pose.id ? { ...item, description } : item))) }} />
            {!inSpace && !pose.description.trim() && <p className="text-xs text-amber-700 dark:text-amber-400">{t('请先描述姿势（至少选择身体姿势），否则转动角度时人物会站起来。')}</p>}
            <ul className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @3xl/section:grid-cols-5">
              {ANGLES.map((angle) => (
                <AngleTile
                  key={angle}
                  pose={pose}
                  angle={angle}
                  pending={pendingOf(angle)}
                  inGroup={inGroup(angle)}
                  canGenerate={canGenerate}
                  inSpace={inSpace}
                  onMore={(count) => make(pose, [angle], count)}
                  onAdd={() => void addToGroup(pose, [angle])}
                  onZoom={(url) => onZoom(url, [pose.photo, ...ready.map((item) => chosenImage(pose, item)!.url), ...(pose.angles[angle]?.options ?? []).map((option) => option.url)].filter((item, i, all) => all.indexOf(item) === i))}
                />
              ))}
            </ul>
          </div>
        )
      })}
    </Section>
  )
}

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

function AngleTile({ pose, angle, pending, inGroup, canGenerate, inSpace, onMore, onAdd, onZoom }: TileProps) {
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
        <Button size="sm" variant="outline" className="mt-auto h-auto min-h-9 whitespace-normal text-xs" disabled={!canGenerate || pending.length > 0} onClick={() => onMore(options.length ? MORE_OPTIONS : 1)}>
          {!options.length ? t('生成这个角度') : options.length === 1 ? t('显示另外 {n} 个备选', { n: MORE_OPTIONS }) : t('再来 {n} 个', { n: MORE_OPTIONS })}
        </Button>
      )}
    </li>
  )
}
