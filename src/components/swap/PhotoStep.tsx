import { LoaderCircleIcon, PersonStandingIcon, ScanLineIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { Field, Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { PicturePicker } from '@/components/light/PicturePicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { NO_ADJUST } from '@/lib/swapPlan'
import { useSpaceWork } from '@/store/spaceWork'
import { addSwapPhoto, correctSwapPose, cutSwapPhoto, patchSwaps, removeSwapPhoto, type SwapPhoto, swapFile, swapWork, useSwapImage } from '@/store/swapStore'
import type { ApiConfig } from '@/types/gallery'

const POSE_FIXES = [
  { label: '看向镜头', words: 'the head and eyes are turned to the camera' },
  { label: '站直', words: 'stands or sits up straight with open, relaxed shoulders' },
  { label: '手臂自然放松', words: 'both arms hang down relaxed beside the body' },
  { label: '双手叉腰', words: 'both hands rest on the hips' },
]

const Busy = ({ text }: { text: string }) => (
  <span className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-black/65 px-2 py-1.5 text-xs text-white"><LoaderCircleIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />{text}</span>
)

function PhotoTile({ photo, picked, onPick }: { photo: SwapPhoto; picked: boolean; onPick: () => void }) {
  const work = useSpaceWork()
  const image = useSwapImage(swapFile.photo(photo.id))
  return (
    <PickTile label={t('选用：{name}', { name: photo.name })} name="" picked={picked} onPick={onPick} image={image || undefined} aspect="aspect-3/4"
      corner={<button type="button" aria-label={t('移除：{name}', { name: photo.name })} onClick={() => void removeSwapPhoto(photo.id)} className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/85"><XIcon className="size-4" /></button>}>
      {work[swapWork.cut(photo.id)] ? <Busy text={t('正在抠出人物…')} /> : work[swapWork.pose(photo.id)] ? <Busy text={t('正在修正姿势…')} /> : null}
    </PickTile>
  )
}

export function PhotoStep({ config, photos, active, ready }: { config: ApiConfig; photos: SwapPhoto[]; active?: SwapPhoto; ready: boolean }) {
  const work = useSpaceWork()
  const [words, setWords] = useState('')
  const add = async (name: string, url: string) => addSwapPhoto(config, name, await fetch(url).then((response) => response.blob()))
  const [cutting, posing] = active ? [Boolean(work[swapWork.cut(active.id)]), Boolean(work[swapWork.pose(active.id)])] : [false, false]
  return (
    <Section step={1} title={t('你的照片')} desc={t('人物、服装与姿势保持不变，只更换周围的环境。')} className="@lg/section:grid-cols-1">
      <PhotoDrop large label={t('点击或拖入人物照片，可多选')} fallbackName={t('照片')} onAdd={({ name, url }) => add(name, url)} />
      <div><PicturePicker onPick={({ name, url }) => void add(name, url)} /></div>
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-3 @md/section:grid-cols-4 @2xl/section:grid-cols-6">
          {photos.map((photo) => <PhotoTile key={photo.id} photo={photo} picked={photo.id === active?.id} onPick={() => void patchSwaps({ active: photo.id, ...(photo.id !== active?.id && { adjust: NO_ADJUST }) })} />)}
        </div>
      )}
      {active && !cutting && active.person === false && <p className="text-sm text-amber-700 dark:text-amber-400">{t('这张照片里没有找到人物，请换一张人物更清楚的照片。')}</p>}
      {active && ready && !cutting && active.person === undefined && <div><Button size="sm" variant="outline" onClick={() => void cutSwapPhoto(config, active.id)}><ScanLineIcon />{t('抠出人物')}</Button></div>}
      {active && ready && (
        <details className="group rounded-xl bg-background p-3">
          <summary className="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-medium"><PersonStandingIcon className="size-4 text-muted-foreground" />{t('修正姿势（可选）')}</summary>
          <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); if (words.trim() && !posing) void correctSwapPose(config, active, words) }}>
            <div className="flex flex-wrap gap-1.5">
              {POSE_FIXES.map((fix) => <Button key={fix.label} type="button" size="sm" variant="outline" aria-pressed={words === fix.words} onClick={() => setWords(fix.words)}>{t(fix.label)}</Button>)}
            </div>
            <Field label={t('要改变什么')} htmlFor="swap-pose" hint={t('修正后的人物由模型重新绘制，会作为新照片加入，原照片不变。先看新照片的脸和手，再更换背景。')}>
              <Input id="swap-pose" value={words} placeholder={t('例如：左手放在口袋里')} onChange={(e) => setWords(e.target.value)} />
            </Field>
            <div><Button type="submit" size="sm" disabled={!words.trim() || posing}>{posing ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <PersonStandingIcon />}{posing ? t('正在修正姿势…') : t('修正姿势')}</Button></div>
          </form>
        </details>
      )}
    </Section>
  )
}
