import { CheckIcon, FolderPlusIcon, SparklesIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { ANGLES } from '@/api/gallery'
import { Field } from '@/components/common/FormSection'
import { MAIN_BUTTON, SIDE_BUTTON } from '@/components/common/ToolStage'
import { type JobState, useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { activeSet, addPoses, createSet } from '@/lib/photoshoot'
import { type Angle, anglePoseId, anglePoses, chosenImage, missingAngles, type MyPose } from '@/lib/poseAngles'
import { cn } from '@/lib/utils'
import { updateMyPoses, updatePhotoshoot, useMyPoses, usePhotoshoot } from '@/store/photoshootStore'
import { useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { Library } from './extraction'
import type { ExtractPanelProps } from './poseExtraction'
import { AngleTile } from './AngleTile'
import { angleKey, drawAngles } from './bodyAngles'
import { queueAngles } from './queueAngles'

/** Saved poses, each with its five angles, and the settings of the chosen one. */
export function usePoseLibrary({ canGenerate, angleTemplateFor, startAngles, onZoom }: ExtractPanelProps): Library {
  const { state: poses } = useMyPoses()
  const { state } = usePhotoshoot()
  const { statesOf } = useQueue()
  const { apiConfig } = useStudio()
  const inSpace = useSpaceModel(apiConfig, 'body')
  const work = useSpaceWork()
  const [id, setId] = useState('')
  const make = (pose: MyPose, angles: Angle[], count = 1) => void (inSpace ? drawAngles(apiConfig, [{ pose, angles }], count) : queueAngles([{ pose, angles }], startAngles, angleTemplateFor, count))
  const set = activeSet(state)
  const pose = poses.find((item) => item.id === id) ?? poses[0]

  const addToGroup = async (pose: MyPose, angles?: Angle[]) => {
    const items = anglePoses(pose, angles)
    await updatePhotoshoot((current) => {
      const base = activeSet(current) ? current : createSet(current, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
      return addPoses(base, activeSet(base)!.id, items)
    })
    toast.success(t('已加入选组：{name}', { name: pose.name }))
  }
  const pendingOf = (pose: MyPose, angle: Angle): JobState[] => [
    ...Array.from({ length: work[angleKey(pose.id, angle)] ?? 0 }, () => 'active' as const),
    ...statesOf((target) => target.kind === 'angle' && target.poseId === pose.id && target.angle === angle),
  ]
  const inGroup = (pose: MyPose, angle: Angle) => Boolean(set?.poses.some((item) => item.id === anglePoseId(pose, angle)))
  const toAdd = pose ? ANGLES.filter((angle) => chosenImage(pose, angle) && !inGroup(pose, angle)) : []
  const missing = pose ? missingAngles(pose).filter((angle) => !pendingOf(pose, angle).length) : []

  return {
    label: t('我的姿势'),
    count: poses.length,
    empty: { title: t('还没有自己的姿势'), text: t('选一张候选，点「生成 5 个角度」，这个姿势就会带着全部角度保存在这里。') },
    sheet: (
      <div className="grid gap-3">
        {poses.map((item) => {
          const ready = ANGLES.filter((angle) => chosenImage(item, angle))
          return (
            <section key={item.id} aria-label={item.name} className={cn('min-w-0 rounded-2xl p-3 ring-inset transition', item === pose ? 'bg-white/10 ring-2 ring-(--pick)' : 'bg-background')}>
              <button type="button" aria-pressed={item === pose} onClick={() => setId(item.id)} className="mb-2.5 flex min-h-9 w-full min-w-0 items-center gap-2 rounded-lg px-1 text-left font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring"><span className="min-w-0 flex-1 truncate">{item.name}</span><span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{t('{n} / {total} 个角度', { n: ready.length, total: ANGLES.length })}</span></button>
              <ul className="grid grid-cols-2 gap-2.5 @xl:grid-cols-3 @6xl:grid-cols-5">
                {ANGLES.map((angle) => (
                  <AngleTile
                    key={angle}
                    pose={item}
                    angle={angle}
                    pending={pendingOf(item, angle)}
                    inGroup={inGroup(item, angle)}
                    canGenerate={canGenerate}
                    inSpace={inSpace}
                    onMore={(count) => { setId(item.id); make(item, [angle], count) }}
                    onAdd={() => void addToGroup(item, [angle])}
                    onZoom={(url) => onZoom(url, [item.photo, ...ready.map((one) => chosenImage(item, one)!.url), ...(item.angles[angle]?.options ?? []).map((option) => option.url)].filter((one, i, all) => all.indexOf(one) === i))}
                  />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    ),
    panel: pose && (
      <div className="grid gap-5">
        <button type="button" aria-label={t('放大：{name}', { name: pose.name })} onClick={() => onZoom(pose.photo)} className="overflow-hidden rounded-xl bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring"><img src={pose.photo} alt={t('原照片：{name}', { name: pose.name })} className="max-h-60 w-full object-contain" /></button>
        <Field label={t('姿势名称')} htmlFor="pose-name"><Input id="pose-name" key={pose.id} value={pose.name} maxLength={80} onChange={(e) => { const name = e.target.value; void updateMyPoses((list) => list.map((item) => (item.id === pose.id ? { ...item, name } : item))) }} /></Field>
        <Field label={t('姿势描述')} htmlFor="pose-words"><Textarea id="pose-words" key={pose.id} value={pose.description} maxLength={200} rows={3} className="bg-background" placeholder={t('描述姿势，如：盘腿坐在地上')} onChange={(e) => { const description = e.target.value; void updateMyPoses((list) => list.map((item) => (item.id === pose.id ? { ...item, description } : item))) }} /></Field>
        {!inSpace && !pose.description.trim() && <p className="text-xs text-amber-300">{t('请先描述姿势（至少选择身体姿势），否则转动角度时人物会站起来。')}</p>}
        <p className="text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">{t('每个姿势有 5 个角度，每个角度先生成 1 张。不满意时再要 2 个备选，点选更好的一张即可替换，选组中的也会一起更换。')}</p>
        <div><Button size="sm" variant="ghost" className="min-h-9 bg-background" disabled={ANGLES.some((angle) => pendingOf(pose, angle).length > 0)} aria-label={t('删除姿势：{name}', { name: pose.name })} onClick={() => { if (window.confirm(t('从「我的姿势」删除「{name}」及其全部角度？选组中的姿势会保留。', { name: pose.name }))) void updateMyPoses((list) => list.filter((item) => item.id !== pose.id)) }}><Trash2Icon />{t('删除')}</Button></div>
      </div>
    ),
    action: pose && (
      <>
        <Button data-apply className={MAIN_BUTTON} disabled={!toAdd.length} onClick={() => void addToGroup(pose, toAdd)}>{toAdd.length ? <FolderPlusIcon /> : <CheckIcon />}{toAdd.length ? t('加入选组（{n} 个角度）', { n: toAdd.length }) : t('已在选组中')}</Button>
        {missing.length > 0 && <Button variant="ghost" className={SIDE_BUTTON} disabled={!canGenerate} onClick={() => make(pose, missing)}><SparklesIcon />{t('生成缺少的角度（{n}）', { n: missing.length })}</Button>}
      </>
    ),
  }
}
