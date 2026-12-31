import { CheckIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { MAIN_BUTTON } from '@/components/common/ToolStage'
import { Tabs } from '@/components/editor/parts'
import { useQueue } from '@/components/photoshoot/useQueue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { DESCRIPTION_LIMIT, withDescription } from '@/lib/describe'
import { toast } from '@/lib/notifications'
import { customOutfit, outfitJobs, type OutfitPhoto, type OutfitStyle } from '@/lib/outfitExtract'
import { FIRST_PROPOSALS, type Proposal, type SourcePhoto } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { updateMyOutfits, updateOutfitPhotos, useMyOutfits, useOutfitPhotos } from '@/store/photoshootStore'
import { describe, isDescribing, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import type { CostumeItem } from '@/types/gallery'
import { DescribeButton } from './DescribeButton'
import type { Extraction, Library } from './extraction'
import type { ExtractPanelProps } from './poseExtraction'
import { ZoomButton } from './ZoomButton'

const STYLES: { id: OutfitStyle; label: string }[] = [{ id: 'real', label: '真实服装' }, { id: 'cosplay', label: 'Cosplay 服装' }]

export function useOutfitExtraction({ templateFor, start }: ExtractPanelProps): Extraction {
  const { state: photos, loaded } = useOutfitPhotos()
  const { statesOf } = useQueue()
  const { apiConfig } = useStudio()
  const canDescribe = useSpaceModel(apiConfig, 'words')
  const work = useSpaceWork()
  const untouched = photos.filter((photo) => !photo.proposals.length)
  const patch = (id: string, change: (photo: OutfitPhoto) => OutfitPhoto) => updateOutfitPhotos((list) => list.map((item) => (item.id === id ? change(item) : item)))

  const describePhoto = (photo: SourcePhoto) => describe(apiConfig, 'outfit', photo, (words) => patch(photo.id, (item) => withDescription(item, words, photo.hint)))

  const saveChosen = async (photo: OutfitPhoto, title: string, chosen: Proposal[]) => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const outfits = chosen.map((proposal, i) => {
      const number = earlier + i + 1
      return customOutfit(proposal.id, number === 1 ? title : `${title} ${number}`, proposal.url, photo.hint)
    })
    const ids = new Set(chosen.map((proposal) => proposal.id))
    await updateMyOutfits((list) => [...outfits, ...list])
    await patch(photo.id, (item) => ({ ...item, proposals: item.proposals.map((proposal) => (ids.has(proposal.id) ? { ...proposal, added: true } : proposal)) }))
    toast.success(t('已保存到「我的服装」'))
  }

  return {
    title: t('从图片提取服装'),
    text: t('上传真人照片、动漫或插画，提取整套服装并单独展示。动漫与插画请选「Cosplay 服装」，会变成真实缝制的服装。图片会发送给当前的生图服务。'),
    dropLabel: t('点击或拖入照片、动漫或插画，可多选'),
    loaded,
    // A series of pictures usually has the same style.
    read: { fallbackName: t('提取的服装'), onAdd: async (photo) => { await updateOutfitPhotos((list) => [...list, { ...photo, style: list.at(-1)?.style ?? 'real' }]); void describePhoto(photo) } },
    all: untouched.length > 1 ? { requests: untouched.length * FIRST_PROPOSALS, start: () => void start('pose', (config) => untouched.flatMap((photo) => outfitJobs(photo, FIRST_PROPOSALS, config, templateFor(config)))) } : undefined,
    items: photos.map((photo) => {
      const title = poseTitle(photo.hint, photo.name)
      const describing = isDescribing(work, photo.id)
      return {
        photo, title, describing,
        pending: statesOf((target) => target.kind === 'outfit' && target.photoId === photo.id),
        addedLabel: t('已保存'),
        addLabel: (n) => t('保存到我的服装（{n}）', { n }),
        onPropose: (count) => void start('pose', (config) => outfitJobs(photo, count, config, templateFor(config))),
        onAdd: (chosen) => void saveChosen(photo, title, chosen),
        onRemove: () => void updateOutfitPhotos((list) => list.filter((item) => item.id !== photo.id)),
        children: (
          <>
            <Tabs label={t('提取成什么')} options={STYLES} value={photo.style} onPick={(style) => void patch(photo.id, (item) => ({ ...item, style }))} />
            <Textarea
              value={photo.hint ?? ''}
              maxLength={DESCRIPTION_LIMIT.outfit}
              rows={4}
              className="bg-background text-sm"
              aria-label={t('服装描述：{name}', { name: title })}
              placeholder={t('描述服装，如：米色西装外套、白衬衫、红色丝带、黑色百褶裙')}
              onChange={(e) => { const hint = e.target.value; void patch(photo.id, (item) => ({ ...item, hint })) }}
            />
            {canDescribe && <DescribeButton busy={describing} filled={Boolean(photo.hint?.trim())} onClick={() => void describePhoto(photo)} />}
            {!photo.hint?.trim() && !describing && <p className="text-xs text-amber-300">{t('请先写出每件衣物、袜子和鞋子，否则结果常常缺少鞋袜。')}</p>}
          </>
        ),
      }
    }),
  }
}

/** Saved outfits as pictures, with the settings of the chosen one. */
export function useOutfitLibrary({ onZoom }: ExtractPanelProps): Library {
  const { state: outfits } = useMyOutfits()
  const { recipe, setCostume, setRecipeMode } = useStudio()
  const [id, setId] = useState('')
  const outfit = outfits.find((item) => item.id === id) ?? outfits[0]
  const worn = (item: CostumeItem) => recipe.costume?.id === item.id && recipe.mode !== 'character'
  return {
    label: t('我的服装'),
    count: outfits.length,
    empty: { title: t('还没有服装'), text: t('选好的候选保存后会出现在这里，连拍与合成台都能使用。') },
    sheet: (
      <div className="grid gap-x-2.5 gap-y-5 [grid-template-columns:repeat(auto-fill,minmax(min(11rem,45%),1fr))]">
        {outfits.map((item) => (
          <PickTile key={item.id} label={t('查看：{name}', { name: item.服装名称 })} name={item.服装名称} note={worn(item) ? t('使用中') : undefined} picked={item === outfit} onPick={() => setId(item.id)} image={item.缩略图} aspect="aspect-3/4" fit="contain"
            corner={<ZoomButton name={item.服装名称} onClick={() => onZoom(item.原图, outfits.map((one) => one.原图))} />} />
        ))}
      </div>
    ),
    panel: outfit && (
      <div className="grid gap-5">
        <img src={outfit.原图} alt={outfit.服装名称} className="max-h-72 w-full rounded-xl bg-background object-contain" />
        <Field label={t('服装名称')} htmlFor="outfit-name"><Input id="outfit-name" key={outfit.id} value={outfit.服装名称} maxLength={80} onChange={(e) => { const name = e.target.value; void updateMyOutfits((list) => list.map((item) => (item.id === outfit.id ? { ...item, 服装名称: name, 检索: name } : item))) }} /></Field>
        <p className="text-[0.8125rem] text-muted-foreground">{t('选用后，连拍与合成台都会使用这套服装。')}</p>
        <div><Button size="sm" variant="ghost" className="min-h-9 bg-background" aria-label={t('删除服装：{name}', { name: outfit.服装名称 })} onClick={() => { if (window.confirm(t('从「我的服装」删除「{name}」？此操作无法撤销。', { name: outfit.服装名称 }))) void updateMyOutfits((list) => list.filter((item) => item.id !== outfit.id)) }}><Trash2Icon />{t('删除')}</Button></div>
      </div>
    ),
    action: outfit && <Button data-apply className={MAIN_BUTTON} disabled={worn(outfit)} onClick={() => { setRecipeMode('mix'); setCostume(outfit); toast.success(t('已选用：{name}', { name: outfit.服装名称 })) }}><CheckIcon />{worn(outfit) ? t('使用中') : t('选用')}</Button>,
  }
}
