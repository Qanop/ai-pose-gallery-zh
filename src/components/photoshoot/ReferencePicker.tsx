import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CheckIcon, ExternalLinkIcon, FlameIcon, SearchIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { charactersQuery, costumesQuery, isNsfwCostume, portraitsQuery } from '@/api/gallery'
import { PickTile } from '@/components/common/PickTile'
import { Button } from '@/components/ui/button'
import { focusDialog } from '@/components/common/focusDialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { characterHair, characterName, characterSearchText, characterSummary, costumeName, localSearchText, portraitStyle, portraitTitle, t, term } from '@/i18n'
import { referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { useMyOutfits } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import type { CharacterCardItem, CostumeItem, PortraitItem } from '@/types/gallery'

export type ReferenceKind = 'portrait' | 'costume' | 'character'

interface Entry {
  id: string
  name: string
  /** One line below the name in the large view. */
  about: string
  thumb: string
  full: string
  /** What the filter buttons look for. */
  tags: string[]
  /** What the list next to the search looks for. */
  group: string
  search: () => string
  item: PortraitItem | CostumeItem | CharacterCardItem
}

const HOT = 'hot'
const MINE = 'mine'
const PAGE = 48
/** Buttons in one row exclude each other; rows are combined. */
const FILTERS: Record<ReferenceKind, string[][]> = {
  portrait: [['短发', '中发', '中长发', '长发'], ['正脸参考', '造型氛围', HOT]],
  costume: [[MINE, '现实', '二次元']],
  character: [['写实', '二次元'], ['女', '男']],
}
const LIBRARY = { portrait: '/portraits', costume: '/costumes', character: '/characters' } as const
const SHAPE: Record<ReferenceKind, { aspect: string; fit: 'cover' | 'contain'; columns: string }> = {
  portrait: { aspect: 'aspect-4/5', fit: 'cover', columns: 'grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]' },
  costume: { aspect: 'aspect-2/3', fit: 'contain', columns: 'grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]' },
  character: { aspect: 'aspect-3/2', fit: 'contain', columns: 'grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]' },
}

const filterText = (id: string) => (id === HOT ? t('Top10 热门') : id === MINE ? t('我的服装') : term(id))

function useEntries(kind: ReferenceKind): Entry[] | undefined {
  const { safeMode } = useStudio()
  const { state: mine } = useMyOutfits()
  const portraits = useQuery({ ...portraitsQuery, enabled: kind === 'portrait' }).data
  const costumes = useQuery({ ...costumesQuery, enabled: kind === 'costume' }).data
  const characters = useQuery({ ...charactersQuery, enabled: kind === 'character' }).data
  return useMemo(() => {
    if (kind === 'portrait') return portraits?.map((item) => ({
      id: item.id, name: portraitStyle(item), about: portraitTitle(item), thumb: item.缩略图, full: item.原图,
      tags: [item.分区, item.发长, ...(item.热门 ? [HOT] : [])], group: item.发型名称,
      search: () => `${item.检索} ${localSearchText([item.分区, item.发长, item.发型名称, item.标题])}`,
      item,
    }))
    if (kind === 'costume') return costumes && [...mine.map((item) => ({ item, own: true })), ...costumes.filter((item) => !safeMode || !isNsfwCostume(item)).map((item) => ({ item, own: false }))].map(({ item, own }) => ({
      id: item.id, name: costumeName(item), about: own ? t('我的服装') : term(item.分类), thumb: item.缩略图, full: item.原图,
      tags: own ? [MINE] : [item.一级分类 || '现实'], group: own ? '' : item.分类,
      search: () => `${item.检索} ${localSearchText([costumeName(item), item.分类, ...(item.标签 || [])])}`,
      item,
    }))
    return characters?.map((item) => ({
      id: item.id, name: characterName(item), about: [characterHair(item), characterSummary(item)].filter(Boolean).join(t('、')), thumb: item.缩略图, full: item.原图,
      tags: [item.画风, item.性别], group: item.分类,
      search: () => `${item.检索} ${characterSearchText(item)}`,
      item,
    }))
  }, [kind, portraits, costumes, characters, mine, safeMode])
}

/** Chooses the model or the outfit without leaving the page: a click shows it large, a button uses it. */
export function ReferencePicker({ kind, current, onClose }: { kind: ReferenceKind; current?: string; onClose: () => void }) {
  const { setPortrait, setCostume, setCharacter } = useStudio()
  const entries = useEntries(kind)
  const [looked, setLooked] = useState(current)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const [picked, setPicked] = useState<(string | undefined)[]>([])
  const [count, setCount] = useState(PAGE)
  const { aspect, fit, columns } = SHAPE[kind]
  const rows = FILTERS[kind].map((row) => row.filter((id) => !entries || entries.some((entry) => entry.tags.includes(id)))).filter((row) => row.length > 1)
  const tagged = useMemo(() => entries?.filter((entry) => picked.every((tag) => !tag || entry.tags.includes(tag))), [entries, picked])
  /** A button that would leave nothing, together with those of the other rows, is off. */
  const fits = (id: string, row: number) => entries?.some((entry) => entry.tags.includes(id) && picked.every((tag, i) => i === row || !tag || entry.tags.includes(tag)))
  const groups = useMemo(() => [...new Set(tagged?.map((entry) => entry.group).filter(Boolean))].sort((a, b) => term(a).localeCompare(term(b))), [tagged])
  // Another filter may have removed the chosen group from the list.
  const activeGroup = groups.includes(group) ? group : 'all'
  const words = query.trim().toLowerCase()
  const found = useMemo(() => tagged?.filter((entry) => (activeGroup === 'all' || entry.group === activeGroup) && (!words || entry.search().toLowerCase().includes(words))), [tagged, activeGroup, words])
  const shown = entries?.find((entry) => entry.id === looked)
  const title = kind === 'portrait' ? t('选择模特') : kind === 'costume' ? t('选择服装') : t('选择角色卡')
  const take = ({ item }: Entry) => {
    if (kind === 'portrait') setPortrait(item as PortraitItem)
    else if (kind === 'costume') setCostume(item as CostumeItem)
    else setCharacter(item as CharacterCardItem)
    onClose()
  }
  const reset = () => setCount(PAGE)
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent onOpenAutoFocus={focusDialog} className="flex h-[92dvh] flex-col gap-4 p-4 sm:max-w-6xl sm:p-6">
        <DialogHeader className="shrink-0 pr-10">
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription>{t('点一张先看大图，满意再选用。')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row-reverse">
          <aside className="flex shrink-0 gap-3 md:w-72 md:flex-col lg:w-80">
            <div className="flex h-36 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted md:h-auto md:min-h-0 md:w-full md:flex-1">
              {shown ? <img key={shown.id} src={referenceImageUrl(shown.full)} alt={shown.name} className="h-full w-full object-contain" /> : <p className="p-4 text-center text-xs text-muted-foreground md:text-sm">{t('还没有选中图片')}</p>}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 md:flex-none">
              {shown && <div className="min-w-0"><p className="line-clamp-2 font-medium">{shown.name}</p><p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{shown.about}</p></div>}
              <Button className="mt-auto h-auto min-h-11 whitespace-normal" disabled={!shown} onClick={() => shown && take(shown)}><CheckIcon />{shown && shown.id === current ? t('继续使用') : kind === 'portrait' ? t('选用这位模特') : kind === 'costume' ? t('选用这套服装') : t('选用这张角色卡')}</Button>
              <Button variant="ghost" size="sm" className="hidden md:inline-flex" asChild><Link to={LIBRARY[kind]}><ExternalLinkIcon />{t('打开完整图库')}</Link></Button>
            </div>
          </aside>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            <div className="flex shrink-0 gap-2">
              <div className="relative min-w-0 flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => { setQuery(e.target.value); reset() }} aria-label={t('搜索')} placeholder={kind === 'portrait' ? t('搜索发型或发色') : kind === 'costume' ? t('搜索衣服、颜色或风格') : t('搜索发型、服装或名字')} className="pl-9" />
              </div>
              <Select value={activeGroup} onValueChange={(value) => { setGroup(value); reset() }}>
                <SelectTrigger aria-label={t('分类')} className="w-36 min-w-0 sm:w-52"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{kind === 'portrait' ? t('所有发型') : t('所有分类')}</SelectItem>
                  {groups.map((id) => <SelectItem key={id} value={id}>{term(id)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {rows.length > 0 && (
              <div className="flex shrink-0 gap-x-4 gap-y-2 overflow-x-auto pb-1 sm:flex-wrap">
                {rows.map((row, i) => (
                  <div key={row[0]} className="flex shrink-0 gap-1.5">
                    {row.map((id) => (
                      <button key={id} type="button" disabled={picked[i] !== id && !fits(id, i)} aria-pressed={picked[i] === id} onClick={() => { setPicked(rows.map((_, at) => (at !== i ? picked[at] : picked[i] === id ? undefined : id))); reset() }}
                        className={cn('flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition disabled:opacity-35', picked[i] === id ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground')}>
                        {id === HOT && <FlameIcon className="size-3.5" />}{filterText(id)}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {!found ? <Skeleton className="h-full min-h-60 rounded-xl" /> : found.length === 0 ? <p className="py-16 text-center text-muted-foreground">{t('没有找到。换个词，或取消上面的筛选。')}</p> : (
                <>
                  <div className={cn('grid gap-x-3 gap-y-4', columns)}>
                    {found.slice(0, count).map((entry) => (
                      <PickTile key={entry.id} label={t('查看：{name}', { name: entry.name })} name={entry.name} picked={entry.id === looked} onPick={() => setLooked(entry.id)} onDoubleClick={() => take(entry)} image={referenceImageUrl(entry.thumb)} aspect={aspect} fit={fit} />
                    ))}
                  </div>
                  {found.length > count && <div className="flex justify-center py-4"><Button variant="outline" onClick={() => setCount(count + PAGE)}>{t('加载更多（剩余 {n} 张）', { n: found.length - count })}</Button></div>}
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
