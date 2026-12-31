import { Link } from '@tanstack/react-router'
import { BotIcon, CameraIcon, CheckIcon, ImageIcon, type LucideIcon, PersonStandingIcon, PlusIcon, RotateCwIcon, ShirtIcon, SparklesIcon, TextIcon, Trash2Icon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { MAIN_BUTTON, SIDE_BUTTON, StageStart, type StageTool, ToolStage } from '@/components/common/ToolStage'
import { SizeSlider } from '@/components/common/SizeSlider'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { useSheetSize } from '@/components/common/useSheetSize'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { FIRST_PROPOSALS, MORE_PROPOSALS } from '@/lib/photoshoot'
import { cn } from '@/lib/utils'
import { useOutfitPhotos, usePosePhotos, useScenePhotos } from '@/store/photoshootStore'
import type { Extraction, ExtractItem, Library } from './extraction'
import { PhotoChips } from './PhotoChips'
import { PhotoDrop } from './PhotoDrop'
import { ProposalBoard } from './ProposalBoard'
import { ProposalLoupe } from './ProposalLoupe'
import { readPhotos } from './readPhotos'

export type Kind = 'poses' | 'outfits' | 'scenes'
type Tool = Kind | 'engine' | 'prompt'

const KINDS: { id: Kind; icon: LucideIcon; label: string; note: string; headline: string; pitch: string }[] = [
  { id: 'poses', icon: PersonStandingIcon, label: '取姿势', note: '从照片提取姿势', headline: '从照片中取出姿势', pitch: '放入一张照片，得到同一姿势的白模与深度图，可用于每一次连拍。' },
  { id: 'outfits', icon: ShirtIcon, label: '取服装', note: '从图片提取服装', headline: '从图片中取出服装', pitch: '照片、动漫或插画都可以。整套服装会单独展示，之后可以穿在任何模特身上。' },
  { id: 'scenes', icon: ImageIcon, label: '取场景', note: '从照片提取场景', headline: '从照片中取出场景', pitch: '人物、灯具与杂物会被移除，留下的空场景可以作为拍摄背景。' },
]

interface Props {
  kind: Kind
  onKind: (kind: Kind) => void
  work: Extraction
  library: Library
  canGenerate: boolean
  onZoom: OpenZoom
  /** Name of the service that draws. */
  engine: string
  enginePanel: ReactNode
  promptPanel: ReactNode
  /** The running queue, and what stands in the way. */
  status: ReactNode
}

const last: { view: 'photos' | 'saved'; picked: Partial<Record<Kind, string>> } = { view: 'photos', picked: {} }
const remember = (next: Partial<typeof last>) => { Object.assign(last, next) }

/** Photos in, references out: the photo next to its proposals in the middle, what was saved one click away. */
export function ExtractStage({ kind, onKind, work, library, canGenerate, onZoom, engine, enginePanel, promptPanel, status }: Props) {
  const [setting, setSetting] = useState<'engine' | 'prompt' | null>(null)
  const [view, setView] = useState(last.view)
  const [picked, setPicked] = useState(last.picked)
  const [chosen, setChosen] = useState<{ photo: string; ids: string[] }>({ photo: '', ids: [] })
  /** The proposal that is shown large, next to the photo. */
  const [viewing, setViewing] = useState('')
  const size = useSheetSize('pose_atlas_proposal_size_v1', { min: 8, max: 24, usual: 12 })
  const photos = { poses: usePosePhotos().state, outfits: useOutfitPhotos().state, scenes: useScenePhotos().state }
  const { items, all } = work
  const item = items.find(({ photo }) => photo.id === picked[kind]) ?? items.at(-1)
  const ids = chosen.photo === item?.photo.id ? chosen.ids : []
  const saved = view === 'saved'

  const show = (next: 'photos' | 'saved') => { remember({ view: next }); setView(next); setSetting(null); setViewing('') }
  const pick = (id: string) => { const next = { ...last.picked, [kind]: id }; remember({ picked: next }); setPicked(next); show('photos') }
  // A new photo is the one to work on.
  const read = { ...work.read, onAdd: async (photo: Parameters<typeof work.read.onAdd>[0]) => { pick(photo.id); await work.read.onAdd(photo) } }
  const toggle = (id: string) => item && setChosen({ photo: item.photo.id, ids: ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id] })
  const remove = ({ photo, onRemove }: ExtractItem) => {
    const unsaved = photo.proposals.filter((proposal) => !proposal.added).length
    if (!unsaved || window.confirm(t('移除照片会同时删除 {n} 张尚未保存的候选，此操作无法撤销。', { n: unsaved }))) onRemove()
  }

  const tools: StageTool<Tool>[] = [
    ...KINDS.map(({ id, icon, label, note }) => ({ id, icon, label: t(label), note: t(note), image: (photos[id].find((photo) => photo.id === picked[id]) ?? photos[id].at(-1))?.url })),
    { id: 'engine', icon: BotIcon, label: t('生图服务'), note: engine, minor: true },
    { id: 'prompt', icon: TextIcon, label: t('提示词'), note: t('提取提示词'), minor: true },
  ]
  const { headline, pitch } = KINDS.find(({ id }) => id === kind)!
  const drop = <PhotoDrop label={work.dropLabel} disabled={!work.loaded} {...read} />
  const more = work.options && <div className="grid gap-3 border-t border-border pt-5"><h3 className="text-sm font-medium">{t('添加照片时')}</h3>{work.options}</div>

  const panel = setting === 'engine' ? enginePanel : setting === 'prompt' ? promptPanel : saved ? library.panel ?? <Intro title={library.label} text={library.empty.text} /> : item ? (
    <div className="grid gap-5">
      <h2 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{item.title}</h2>
      <div className="grid gap-2.5">{item.children}</div>
      <div><Button size="sm" variant="ghost" className="min-h-9 bg-background" disabled={item.pending.length > 0 || item.describing} onClick={() => remove(item)}><Trash2Icon />{t('移除照片')}</Button></div>
      {more}
    </div>
  ) : <div className="grid gap-5"><Intro title={work.title} text={work.text} />{drop}{more}</div>

  const proposals = item?.photo.proposals ?? []
  const large = saved ? -1 : proposals.findIndex((proposal) => proposal.id === viewing)
  const turn = (by: number) => setViewing(proposals[(large + by + proposals.length) % proposals.length].id)
  const toAdd = proposals.filter((proposal) => ids.includes(proposal.id) && !proposal.added)
  const extra = item?.extra, forExtra = extra ? proposals.filter((proposal) => ids.includes(proposal.id) && !extra.done(proposal)) : []
  const done = () => setChosen({ photo: '', ids: [] })
  const busy = !canGenerate || Boolean(item?.describing)
  const action = saved ? library.action : item && (proposals.length ? (
    <>
      <Button data-apply className={MAIN_BUTTON} disabled={!toAdd.length} onClick={() => { item.onAdd(toAdd); done() }}><CheckIcon />{toAdd.length ? item.addLabel(toAdd.length) : t('选出最接近照片的候选')}</Button>
      {extra && forExtra.length > 0 && <Button variant="ghost" className={SIDE_BUTTON} disabled={!canGenerate || Boolean(extra.missing)} onClick={() => { extra.onClick(forExtra); done() }}><RotateCwIcon />{extra.label(forExtra.length)}</Button>}
      {extra?.missing && forExtra.length > 0 && <p className="text-xs text-amber-300">{extra.missing}</p>}
      <div className="grid auto-cols-fr grid-flow-col gap-2">{MORE_PROPOSALS.map((n) => <Button key={n} variant="ghost" className={SIDE_BUTTON} disabled={busy} onClick={() => item.onPropose(n)}><PlusIcon />{t('再生成 {n} 张', { n })}</Button>)}</div>
    </>
  ) : <Button data-apply className={MAIN_BUTTON} disabled={busy || item.pending.length > 0} onClick={() => item.onPropose(FIRST_PROPOSALS)}><SparklesIcon />{t('生成 {n} 张候选', { n: FIRST_PROPOSALS })}</Button>)

  return (
    <ToolStage
      label={t('参考提取台')} tools={tools} tool={setting ?? kind} panel={panel} panelKey={`${setting}|${kind}|${view}|${item?.photo.id}`} status={status} action={action}
      onTool={(id) => { if (id === 'engine' || id === 'prompt') setSetting(id); else { setSetting(null); onKind(id) } }}
      onKey={(key) => {
        if (large >= 0) {
          if (key === 'Escape') setViewing('')
          else if (key === 'ArrowLeft' || key === 'ArrowRight') turn(key === 'ArrowRight' ? 1 : -1)
          else return false
          return true
        }
        if (saved || items.length < 2 || !item || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return false
        pick(items[(items.indexOf(item) + (key === 'ArrowRight' ? 1 : -1) + items.length) % items.length].photo.id)
        return true
      }}
      onFiles={(files) => void readPhotos(files, read)}
      glow={item && !saved ? <img key={item.photo.id} src={item.photo.url} alt="" className="stage-glow" /> : <div className="softbox h-full" />}
      top={(
        <div className="flex min-w-0 items-center gap-2">
          <PhotoChips items={items} current={saved ? undefined : item} label={t('来源照片')} onPick={pick}><PhotoDrop small label={work.dropLabel} disabled={!work.loaded} {...read} /></PhotoChips>
          <Button variant="ghost" className="hidden min-h-10 shrink-0 bg-background @4xl:inline-flex" asChild><Link to="/photoshoot"><CameraIcon />{t('去连拍')}</Link></Button>
        </div>
      )}
    >
      {item && large >= 0 ? <ProposalLoupe item={item} at={large} paper={kind === 'poses'} ids={ids} onToggle={toggle} onShow={setViewing} onZoom={onZoom} /> : (
        <>
          <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-1.5 pb-2.5">
            <div role="group" aria-label={t('来源与结果')} className="flex gap-1 rounded-xl bg-background p-1">
              {([['photos', t('来源照片'), items.length], ['saved', library.label, library.count]] as const).map(([id, label, count]) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)} className={cn('min-h-8 rounded-lg px-3 text-[0.8125rem] font-medium whitespace-nowrap tabular-nums transition outline-none focus-visible:ring-3 focus-visible:ring-ring', view === id ? 'bg-white/16' : 'text-muted-foreground hover:text-foreground')}>{label} ({count})</button>
              ))}
            </div>
            {!saved && item && <SizeSlider {...size} className="ml-auto" />}
            {all && !saved && <Button variant="ghost" className="ml-auto min-h-10 @3xl:ml-0" disabled={!canGenerate} onClick={all.start}><SparklesIcon />{t('全部生成（{n} 次请求）', { n: all.requests })}</Button>}
          </div>
          {saved
            ? library.count ? <div className="scroll-quiet min-h-0 flex-1 p-1 @3xl:overflow-y-auto">{library.sheet}</div>
              : <StageStart title={library.empty.title} text={library.empty.text}><PhotoDrop button label={t('选择照片')} disabled={!work.loaded} {...read} /></StageStart>
            : item ? <ProposalBoard item={item} paper={kind === 'poses'} size={size.size} ids={ids} onToggle={toggle} onOpen={setViewing} onZoom={onZoom} />
              : <StageStart title={t(headline)} text={t(pitch)}><PhotoDrop button label={t('选择照片')} disabled={!work.loaded} {...read} /><p className="w-full text-sm text-muted-foreground">{t('也可以拖入多张照片，或直接粘贴。')}</p></StageStart>}
        </>
      )}
    </ToolStage>
  )
}

const Intro = ({ title, text }: { title: string; text: string }) => <div><h2 className="text-xl font-semibold tracking-tight">{title}</h2><p className="mt-1.5 text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">{text}</p></div>
