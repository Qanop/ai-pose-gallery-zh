import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon, ArrowRightIcon, CameraIcon, LoaderCircleIcon, PersonStandingIcon, PlusIcon, ScanLineIcon, Trash2Icon, XIcon } from 'lucide-react'
import { isNsfwPose } from '@/api/gallery'
import { Field, Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { poseName, t, term } from '@/i18n'
import { burstJobs, depthJob, describePose, movePose, patchPose, patchSet, photoAspect, type PoseSet, removePose, setAllDepth, setAllFraming, type Shot } from '@/lib/photoshoot'
import { type Framing, FRAMINGS } from '@/lib/framing'
import { poseHasDepth, poseImagePath, poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { poseText, promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { loadImage } from '@/services/aiShared'
import { deleteSet, newSet, updatePhotoshoot } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'
import { useQueue } from './useQueue'
import type { StartJobs } from './useStartJobs'

interface Props {
  sets: PoseSet[]
  set: PoseSet | null
  shots: Shot[]
  canShoot: boolean
  start: StartJobs
  onZoom: OpenZoom
}

const framingText = (framing: Framing) => ({
  knees: t('七分身（膝盖以上）'), waist: t('半身（腰部以上）'), close: t('特写（头与肩）'), face: t('脸部特写'), top: t('细节：上衣（胸前）'), belt: t('细节：腰部'), skirt: t('细节：裙子与短裤（胯部）'),
})[framing]

/** `value` undefined shows the label instead of a choice. */
function FramingSelect({ label, value, onChange, className }: { label: string; value?: Framing | 'full'; onChange: (framing?: Framing) => void; className?: string }) {
  return (
    <Select value={value ?? ''} onValueChange={(next) => next && onChange(FRAMINGS.find((framing) => framing === next))}>
      <SelectTrigger size="sm" className={className} aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="full">{t('全身')}</SelectItem>
        {FRAMINGS.map((framing) => <SelectItem key={framing} value={framing}>{framingText(framing)}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export function PoseSetPanel({ sets, set, shots, canShoot, start, onZoom }: Props) {
  const { recipe, apiConfig, safeMode } = useStudio()
  const family = promptFamily(apiConfig)
  const { statesOf } = useQueue()
  const poses = set ? set.poses.filter((pose) => !safeMode || !isNsfwPose(pose)) : []
  const hidden = (set?.poses.length ?? 0) - poses.length
  const setBusy = set ? statesOf((target) => 'setId' in target && target.setId === set.id).length > 0 : false
  const depthReady = poses.filter(poseHasDepth)

  const createDepth = async (pose: PoseItem) => {
    if (!set) return
    const { width, height } = await loadImage(pose.原图)
    void start('pose', (config) => [depthJob(set.id, pose, photoAspect(width, height), config)])
  }

  return (
    <Section
      title={t('2. 姿势选组')}
      desc={t('把多个姿势放进一个选组，连拍时按这里的顺序逐个生成。')}
      className="@lg/section:grid-cols-1"
      actions={<Button size="sm" variant="outline" onClick={() => void newSet()}><PlusIcon />{t('新建选组')}</Button>}
    >
      {sets.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {sets.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === set?.id}
              onClick={() => void updatePhotoshoot((state) => ({ ...state, activeId: item.id }))}
              className={cn('max-w-48 truncate rounded-full px-3 py-1.5 text-xs font-medium transition', item.id === set?.id ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:text-foreground')}
            >
              {item.name} ({item.poses.length})
            </button>
          ))}
        </div>
      )}

      {set && (
        <Field label={t('选组名称')} htmlFor="set-name">
          <div className="flex gap-1.5">
            <Input id="set-name" value={set.name} onChange={(e) => void updatePhotoshoot((state) => patchSet(state, set.id, { name: e.target.value }))} />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('删除选组')}
              disabled={setBusy}
              onClick={() => {
                if (window.confirm(t('删除选组「{name}」及其中的全部写真？此操作无法撤销。', { name: set.name }))) void deleteSet(set.id)
              }}
            >
              <Trash2Icon />
            </Button>
          </div>
        </Field>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" asChild><Link to="/poses"><PersonStandingIcon />{t('从姿势库添加')}</Link></Button>
        <Button size="sm" variant="outline" asChild><Link to="/extractor" search={{ tab: 'poses' }}><ScanLineIcon />{t('从照片提取')}</Link></Button>
        {set && depthReady.length > 0 && (
          <>
            <Button size="sm" variant="outline" onClick={() => void updatePhotoshoot((state) => setAllDepth(state, set.id, false))}>{t('全部用白模')}</Button>
            <Button size="sm" variant="outline" onClick={() => void updatePhotoshoot((state) => setAllDepth(state, set.id, true))}>{t('全部用深度图')}</Button>
          </>
        )}
        {set && poses.length > 1 && <FramingSelect label={t('全部景别')} onChange={(framing) => void updatePhotoshoot((state) => setAllFraming(state, set.id, framing))} />}
        {hidden > 0 && <span className="text-xs text-muted-foreground">{t('安全模式已隐藏 {n} 个 18+ 姿势，连拍时会跳过', { n: hidden })}</span>}
      </div>

      {set && poses.length > 0 ? (
        <ol className="grid grid-cols-2 gap-3 @md/section:grid-cols-3 @2xl/section:grid-cols-4">
          {poses.map((pose, i) => {
            const shotStates = statesOf((target) => target.kind === 'shot' && target.setId === set.id && target.poseId === pose.id)
            const depthStates = statesOf((target) => target.kind === 'depth' && target.setId === set.id && target.poseId === pose.id)
            const busy = shotStates.length + depthStates.length > 0
            const taken = shots.filter((shot) => shot.poseId === pose.id).length
            const hasDepth = poseHasDepth(pose)
            const status = shotStates.includes('active') ? t('拍摄中') : shotStates.includes('failed') ? t('失败') : shotStates.length ? t('排队 {n}', { n: shotStates.length }) : taken ? t('已拍 {n}', { n: taken }) : ''
            return (
              <li key={pose.id} className="flex min-w-0 flex-col gap-1.5 rounded-2xl bg-background p-2">
                <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-muted">
                  <button type="button" aria-label={t('放大：{name}', { name: poseName(pose) })} onClick={() => onZoom(referenceImageUrl(poseImagePath(pose)), poses.map((item) => referenceImageUrl(poseImagePath(item))))} className="block h-full w-full cursor-zoom-in">
                    <img src={referenceImageUrl(poseThumbPath(pose))} alt={poseName(pose)} loading="lazy" className="h-full w-full object-contain" />
                  </button>
                  <span className="absolute top-1.5 left-1.5 rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-white">{i + 1}</span>
                  <button
                    type="button"
                    aria-label={t('从选组移除：{name}', { name: poseName(pose) })}
                    disabled={busy}
                    onClick={() => void updatePhotoshoot((state) => removePose(state, set.id, pose.id))}
                    className="absolute top-1 right-1 flex size-9 items-center justify-center rounded-full bg-black/65 text-white hover:bg-destructive disabled:opacity-40"
                  >
                    <XIcon className="size-4" />
                  </button>
                  {status && (
                    <span className={cn('absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold', shotStates.includes('failed') ? 'bg-destructive text-white' : shotStates.length ? 'bg-primary text-primary-foreground' : 'bg-emerald-600 text-white')}>
                      {shotStates.includes('active') && <LoaderCircleIcon className="size-3 animate-spin motion-reduce:animate-none" />}
                      {status}
                    </span>
                  )}
                </div>
                <div className="text-sm leading-snug font-medium [overflow-wrap:anywhere]">{poseName(pose)}{pose.角度 ? ` · ${term(pose.角度)}` : ''}</div>
                <Textarea
                  value={pose.姿势说明 ?? ''}
                  maxLength={200}
                  rows={2}
                  className="min-h-14 resize-none px-2 py-1.5 text-sm md:text-xs"
                  aria-label={t('姿势描述：{name}', { name: poseName(pose) })}
                  placeholder={poseText(pose, family) || t('描述姿势，如：盘腿坐在地上')}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\n+/g, ' ')
                    // Library poses keep their name; the words only replace what the prompt says about them.
                    void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, pose.source === 'custom' ? describePose(value, t('照片姿势')) : { 姿势说明: value }))
                  }}
                />
                <FramingSelect label={t('景别：{name}', { name: poseName(pose) })} value={pose.framing ?? 'full'} onChange={(framing) => void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, { framing }))} className="w-full min-w-0 text-xs" />
                {hasDepth ? (
                  <div className="inline-flex rounded-md bg-muted p-0.5 text-xs">
                    {[false, true].map((useDepth) => (
                      <button
                        key={String(useDepth)}
                        type="button"
                        aria-pressed={Boolean(pose.useDepth) === useDepth}
                        onClick={() => void updatePhotoshoot((state) => patchPose(state, set.id, pose.id, { useDepth }))}
                        className={cn('min-h-9 flex-1 rounded px-1.5', Boolean(pose.useDepth) === useDepth ? 'bg-background font-semibold shadow-2xs' : 'text-muted-foreground')}
                      >
                        {useDepth ? t('深度图') : t('白模')}
                      </button>
                    ))}
                  </div>
                ) : (
                  <Button variant="outline" className="h-auto min-h-9 whitespace-normal text-xs" disabled={depthStates.length > 0} onClick={() => void createDepth(pose)}>
                    {depthStates.length > 0 ? <><LoaderCircleIcon className={cn(depthStates[0] === 'active' && 'animate-spin motion-reduce:animate-none')} />{t('深度图排队中')}</> : t('生成深度图')}
                  </Button>
                )}
                <div className="mt-auto grid grid-cols-2 gap-1.5">
                  <Button variant="outline" aria-label={t('前移')} disabled={i === 0} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, -1))}><ArrowLeftIcon /></Button>
                  <Button variant="outline" aria-label={t('后移')} disabled={i === poses.length - 1} onClick={() => void updatePhotoshoot((state) => movePose(state, set.id, pose.id, 1))}><ArrowRightIcon /></Button>
                  <Button variant="secondary" className="col-span-2 h-10" disabled={!canShoot} onClick={() => void start('shot', (config) => burstJobs({ recipe, config, set, poses: [pose], perPose: 1 }))}>
                    <CameraIcon />{taken ? t('补拍') : t('只拍这张')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="rounded-xl bg-background px-4 py-8 text-center text-sm text-muted-foreground">{t('选组还是空的。从姿势库添加，或从照片提取姿势。')}</p>
      )}
    </Section>
  )
}
