import { Link } from '@tanstack/react-router'
import { IdCardIcon, type LucideIcon, PersonStandingIcon, ScanLineIcon, ShirtIcon, UserRoundIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { Choice } from '@/components/common/Choice'
import { Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { Tabs } from '@/components/editor/parts'
import { Button } from '@/components/ui/button'
import { characterName, costumeName, portraitStyle, t } from '@/i18n'
import { ownPrompt, patchSet, type PoseSet } from '@/lib/photoshoot'
import { referenceImageUrl } from '@/lib/recipeImages'
import { canBeAdult, canSetAge, type ModelAge, promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { updatePhotoshoot, useMyOutfits } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import { OutfitWords } from './OutfitWords'
import { ReferencePicker } from './ReferencePicker'

interface SlotProps {
  icon: LucideIcon
  label: string
  empty: string
  name?: string
  image?: string
  /** Width to height of the frame. */
  aspect: string
  fit?: 'contain'
  onOpen: () => void
  onClear: () => void
}

/** The chosen reference, large. A click on it chooses another one. */
function Slot({ icon: Icon, label, empty, name, image, aspect, fit, onOpen, onClear }: SlotProps) {
  return (
    <div className="relative min-w-0 overflow-hidden rounded-2xl bg-background">
      <button type="button" aria-label={`${label}: ${name || empty}`} onClick={onOpen} className={cn('group flex w-full items-center justify-center text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset', aspect)}>
        {image ? <img src={referenceImageUrl(image)} alt="" className={cn('h-full w-full transition group-hover:brightness-110', fit === 'contain' ? 'object-contain' : 'object-cover object-[50%_18%]')} /> : <Icon className="size-10" strokeWidth={1.25} />}
      </button>
      <div className="flex items-center gap-2 p-2 pl-3.5">
        <p className={cn('line-clamp-2 min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]', !name && 'font-normal text-muted-foreground')}>{name || empty}</p>
        {name && <Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label={t('清除{label}', { label })} title={t('清除{label}', { label })} onClick={onClear}><XIcon /></Button>}
        <Button variant={name ? 'ghost' : 'default'} className={cn('min-h-10 shrink-0', name && 'bg-background')} onClick={onOpen}>{name ? t('更换') : t('去选择')}</Button>
      </div>
    </div>
  )
}

const MODES = [{ id: 'mix', label: '人像 + 服装' }, { id: 'character', label: '角色卡' }] as const

export function ModelPanel({ set }: { set: PoseSet | null }) {
  const { recipe, apiConfig, setRecipeMode, setCharacter, setPortrait } = useStudio()
  const [picking, setPicking] = useState(false)
  const isCharacter = recipe.mode === 'character'
  const patch = (change: Partial<PoseSet>) => { if (set) void updatePhotoshoot((state) => patchSet(state, set.id, change)) }
  return (
    <Section title={isCharacter ? t('角色卡') : t('模特')} desc={isCharacter ? t('一张图同时决定脸与服装') : t('脸、头发与肤色。整组写真共用，与合成台的配方同步。')}>
      <Tabs label={t('参考组合模式')} options={MODES} value={recipe.mode ?? 'mix'} onPick={setRecipeMode} />
      {isCharacter
        ? <Slot icon={IdCardIcon} label={t('角色卡')} empty={t('未选择角色卡')} aspect="aspect-3/2" fit="contain" onOpen={() => setPicking(true)} name={recipe.character ? characterName(recipe.character) : undefined} image={recipe.character?.缩略图} onClear={() => setCharacter(null)} />
        : <Slot icon={UserRoundIcon} label={t('模特')} empty={t('未选择模特')} aspect="aspect-4/3" onOpen={() => setPicking(true)} name={recipe.portrait ? portraitStyle(recipe.portrait) : undefined} image={recipe.portrait?.缩略图} onClear={() => setPortrait(null)} />}
      {set && canSetAge(recipe) && (
        <Choice<ModelAge> icon={UserRoundIcon} label={t('模特年龄')} value={set.age ?? 'young'} onChange={(age) => patch({ age: age === 'old' ? 'old' : undefined })}
          hint={ownPrompt(set, promptFamily(apiConfig)) !== undefined ? t('连拍提示词已手动修改，年龄设置不会生效。点提示词的「重置」即可恢复。') : undefined}
          options={[{ value: 'young', label: t('年轻'), note: t('约 20 岁') }, { value: 'old', label: t('年长'), note: t('约 50 岁') }]} />
      )}
      {set && canBeAdult(apiConfig) && (
        <Choice<'adult' | 'drawing'> icon={PersonStandingIcon} label={t('身材比例')} value={set.body ?? 'adult'} onChange={(body) => patch({ body: body === 'drawing' ? 'drawing' : undefined })}
          options={[{ value: 'adult', label: t('成人'), note: '160-175 cm' }, { value: 'drawing', label: t('与白模一致'), note: t('头可能偏大') }]} />
      )}
      {picking && <ReferencePicker kind={isCharacter ? 'character' : 'portrait'} current={(isCharacter ? recipe.character : recipe.portrait)?.id} onClose={() => setPicking(false)} />}
    </Section>
  )
}

export function OutfitPanel() {
  const { recipe, apiConfig, setCostume } = useStudio()
  const { state: outfits } = useMyOutfits()
  const [picking, setPicking] = useState(false)
  if (recipe.mode === 'character') return <Section title={t('服装')} desc={t('现在使用角色卡，它同时决定脸与服装。要单独选择服装，请在「模特」中切换到「人像 + 服装」。')}>{null}</Section>
  return (
    <Section title={t('服装')} desc={t('衣服、鞋与配饰')} actions={<Button size="sm" variant="ghost" className="min-h-9 bg-background" asChild><Link to="/extractor" search={{ tab: 'outfits' }}><ScanLineIcon />{t('从图片提取')}</Link></Button>}>
      <Slot icon={ShirtIcon} label={t('服装')} empty={t('未选择服装（沿用人像中的服装）')} aspect="aspect-square" fit="contain" onOpen={() => setPicking(true)} name={recipe.costume ? costumeName(recipe.costume) : undefined} image={recipe.costume?.缩略图} onClear={() => setCostume(null)} />
      {recipe.costume && promptFamily(apiConfig) === 'flux' && <OutfitWords item={recipe.costume} config={apiConfig} />}
      {outfits.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">{t('我的服装')}</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {outfits.map((outfit) => <PickTile key={outfit.id} label={t('选用：{name}', { name: outfit.服装名称 })} name="" note={outfit.服装名称} picked={recipe.costume?.id === outfit.id} onPick={() => setCostume(outfit)} image={outfit.缩略图} aspect="aspect-3/4" />)}
          </div>
        </div>
      )}
      {picking && <ReferencePicker kind="costume" current={recipe.costume?.id} onClose={() => setPicking(false)} />}
    </Section>
  )
}
