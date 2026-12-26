import { Link } from '@tanstack/react-router'
import { CameraIcon, CheckIcon, SparklesIcon, Trash2Icon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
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
import { cn } from '@/lib/utils'
import { updateMyOutfits, updateOutfitPhotos, useMyOutfits, useOutfitPhotos } from '@/store/photoshootStore'
import { describe, isDescribing, useSpaceModel, useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import { DescribeButton } from './DescribeButton'
import { PhotoDrop } from './PhotoDrop'
import type { ExtractPanelProps } from './PosePanel'
import { ProposalCard } from './ProposalCard'

const STYLES: { id: OutfitStyle; label: string }[] = [{ id: 'real', label: '真实服装' }, { id: 'cosplay', label: 'Cosplay 服装' }]

export function OutfitPanel({ canGenerate, templateFor, start, onZoom }: ExtractPanelProps) {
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

  return (
    <>
      <Section
        title={t('从图片提取服装')}
        desc={t('上传真人照片、动漫或插画，提取整套服装并单独展示。动漫与插画请选「Cosplay 服装」，会变成真实缝制的服装。图片会发送给当前的生图服务。')}
        className="@lg/section:grid-cols-1"
        actions={untouched.length > 1 && (
          <Button size="sm" disabled={!canGenerate} onClick={() => void start('pose', (config) => untouched.flatMap((photo) => outfitJobs(photo, FIRST_PROPOSALS, config, templateFor(config))))}>
            <SparklesIcon />{t('全部生成（{n} 次请求）', { n: untouched.length * FIRST_PROPOSALS })}
          </Button>
        )}
      >
        <PhotoDrop
          label={t('点击或拖入照片、动漫或插画，可多选')}
          fallbackName={t('提取的服装')}
          disabled={!loaded}
          // A series of pictures usually has the same style.
          onAdd={async (photo) => { await updateOutfitPhotos((list) => [...list, { ...photo, style: list.at(-1)?.style ?? 'real' }]); void describePhoto(photo) }}
        />
        {photos.map((photo) => {
          const title = poseTitle(photo.hint, photo.name)
          const describing = isDescribing(work, photo.id)
          return (
            <ProposalCard
              key={photo.id}
              photo={photo}
              title={title}
              pending={statesOf((target) => target.kind === 'outfit' && target.photoId === photo.id)}
              canGenerate={canGenerate}
              describing={describing}
              addedLabel={t('已保存')}
              addLabel={(n) => t('保存到我的服装（{n}）', { n })}
              onPropose={(count) => void start('pose', (config) => outfitJobs(photo, count, config, templateFor(config)))}
              onAdd={(chosen) => void saveChosen(photo, title, chosen)}
              onRemove={() => void updateOutfitPhotos((list) => list.filter((item) => item.id !== photo.id))}
              onZoom={onZoom}
            >
              <div role="group" aria-label={t('提取成什么')} className="grid grid-cols-2 rounded-lg bg-muted p-0.5 text-xs">
                {STYLES.map(({ id, label }) => (
                  <button key={id} type="button" aria-pressed={photo.style === id} onClick={() => void patch(photo.id, (item) => ({ ...item, style: id }))}
                    className={cn('rounded-md px-1.5 py-1.5 font-medium transition', photo.style === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                    {t(label)}
                  </button>
                ))}
              </div>
              <Textarea
                value={photo.hint ?? ''}
                maxLength={DESCRIPTION_LIMIT.outfit}
                rows={3}
                className="text-xs"
                aria-label={t('服装描述：{name}', { name: title })}
                placeholder={t('描述服装，如：米色西装外套、白衬衫、红色丝带、黑色百褶裙')}
                onChange={(e) => { const hint = e.target.value; void patch(photo.id, (item) => ({ ...item, hint })) }}
              />
              {canDescribe && <DescribeButton busy={describing} filled={Boolean(photo.hint?.trim())} onClick={() => void describePhoto(photo)} />}
              {!photo.hint?.trim() && !describing && <p className="text-xs text-amber-700 dark:text-amber-400">{t('请先写出每件衣物、袜子和鞋子，否则结果常常缺少鞋袜。')}</p>}
            </ProposalCard>
          )
        })}
      </Section>
      <MyOutfits onZoom={onZoom} />
    </>
  )
}

function MyOutfits({ onZoom }: Pick<ExtractPanelProps, 'onZoom'>) {
  const { state: outfits } = useMyOutfits()
  const { recipe, setCostume, setRecipeMode } = useStudio()
  if (!outfits.length) return null
  return (
    <Section
      title={t('我的服装（{n}）', { n: outfits.length })}
      desc={t('选用后，连拍与合成台都会使用这套服装。')}
      className="grid-cols-2 @lg/section:grid-cols-3 @3xl/section:grid-cols-4"
      actions={<Button size="sm" variant="outline" asChild><Link to="/photoshoot"><CameraIcon />{t('去连拍')}</Link></Button>}
    >
      {outfits.map((outfit) => {
        const worn = recipe.costume?.id === outfit.id && recipe.mode !== 'character'
        return (
          <div key={outfit.id} className={cn('min-w-0 space-y-1.5 rounded-2xl bg-background p-2 ring-2', worn ? 'ring-primary' : 'ring-transparent')}>
            <button type="button" aria-label={t('放大：{name}', { name: outfit.服装名称 })} onClick={() => onZoom(outfit.原图, outfits.map((item) => item.原图))} className="block aspect-3/4 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
              <img src={outfit.缩略图} alt={outfit.服装名称} className="h-full w-full object-contain" />
            </button>
            <Input value={outfit.服装名称} maxLength={80} className="h-7 px-2 text-xs" aria-label={t('服装名称')} onChange={(e) => { const name = e.target.value; void updateMyOutfits((list) => list.map((item) => (item.id === outfit.id ? { ...item, 服装名称: name, 检索: name } : item))) }} />
            <div className="flex gap-1">
              <Button size="sm" variant={worn ? 'secondary' : 'default'} className="flex-1" disabled={worn} onClick={() => { setRecipeMode('mix'); setCostume(outfit); toast.success(t('已选用：{name}', { name: outfit.服装名称 })) }}>
                <CheckIcon />{worn ? t('使用中') : t('选用')}
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={t('删除服装：{name}', { name: outfit.服装名称 })} onClick={() => { if (window.confirm(t('从「我的服装」删除「{name}」？此操作无法撤销。', { name: outfit.服装名称 }))) void updateMyOutfits((list) => list.filter((item) => item.id !== outfit.id)) }}><Trash2Icon /></Button>
            </div>
          </div>
        )
      })}
    </Section>
  )
}
