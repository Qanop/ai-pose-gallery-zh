import { Link } from '@tanstack/react-router'
import { IdCardIcon, type LucideIcon, PersonStandingIcon, ScanLineIcon, ShirtIcon, UserRoundIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { Choice } from '@/components/common/Choice'
import { Section } from '@/components/common/FormSection'
import { PickTile } from '@/components/common/PickTile'
import { Button } from '@/components/ui/button'
import { characterName, costumeName, portraitStyle, t } from '@/i18n'
import { ownPrompt, patchSet, type PoseSet } from '@/lib/photoshoot'
import { referenceImageUrl } from '@/lib/recipeImages'
import { canBeAdult, canSetAge, type ModelAge, promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { updatePhotoshoot, useMyOutfits } from '@/store/photoshootStore'
import { useStudio } from '@/store/studioStore'
import { OutfitWords } from './OutfitWords'
import { type ReferenceKind, ReferencePicker } from './ReferencePicker'

interface SlotProps {
  icon: LucideIcon
  label: string
  /** What the picture is used for. */
  about: string
  empty: string
  name?: string
  image?: string
  wide?: boolean
  onOpen: () => void
  onClear: () => void
}

function Slot({ icon: Icon, label, about, empty, name, image, wide, onOpen, onClear }: SlotProps) {
  return (
    <div className="flex min-w-0 gap-4 rounded-2xl bg-background p-3">
      <button type="button" aria-label={`${label}: ${name || empty}`} onClick={onOpen} className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground transition hover:opacity-85', wide ? 'aspect-3/2 w-1/2 max-w-80' : 'aspect-3/4 w-32 @2xl/section:w-36')}>
        {image ? <img src={referenceImageUrl(image)} alt="" className={cn('h-full w-full', wide ? 'object-contain' : 'object-cover')} /> : <Icon className="size-8" />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 text-muted-foreground" />{label}</h3>
        <p className="text-xs text-muted-foreground">{about}</p>
        <p className={cn('mt-1 line-clamp-3 text-sm [overflow-wrap:anywhere]', !name && 'text-muted-foreground')}>{name || empty}</p>
        <div className="mt-auto flex gap-1 pt-2">
          <Button variant={name ? 'outline' : 'default'} size="sm" onClick={onOpen}>{name ? t('更换') : t('去选择')}</Button>
          {name && <Button variant="ghost" size="icon-sm" aria-label={t('清除{label}', { label })} onClick={onClear}><XIcon /></Button>}
        </div>
      </div>
    </div>
  )
}

export function ModelPanel({ set }: { set: PoseSet | null }) {
  const { recipe, apiConfig, setRecipeMode, setCharacter, setPortrait, setCostume } = useStudio()
  const { state: outfits } = useMyOutfits()
  const [picking, setPicking] = useState<ReferenceKind | null>(null)
  const isCharacter = recipe.mode === 'character'
  const patch = (change: Partial<PoseSet>) => { if (set) void updatePhotoshoot((state) => patchSet(state, set.id, change)) }
  const aged = set && canSetAge(recipe)
  const shaped = set && canBeAdult(apiConfig)
  return (
    <Section
      id="shoot-model"
      step={1}
      title={t('模特与服装')}
      desc={t('整组写真共用这里的模特与服装，与合成台的配方同步。')}
      className="@lg/section:grid-cols-1"
      actions={
        <div role="tablist" aria-label={t('参考组合模式')} className="inline-flex rounded-lg bg-background p-0.5">
          {([['mix', t('人像 + 服装')], ['character', t('角色卡')]] as const).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={(recipe.mode ?? 'mix') === mode}
              onClick={() => setRecipeMode(mode)}
              className={cn('rounded-md px-3 py-1.5 text-xs font-medium transition', (recipe.mode ?? 'mix') === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      <div className="grid min-w-0 gap-3 @lg/section:grid-cols-2">
        {isCharacter ? (
          <div className="@lg/section:col-span-2">
            <Slot icon={IdCardIcon} label={t('角色卡')} about={t('一张图同时决定脸与服装')} empty={t('未选择角色卡')} wide onOpen={() => setPicking('character')}
              name={recipe.character ? characterName(recipe.character) : undefined} image={recipe.character?.缩略图} onClear={() => setCharacter(null)} />
          </div>
        ) : (
          <>
            <Slot icon={UserRoundIcon} label={t('模特')} about={t('脸、头发与肤色')} empty={t('未选择模特')} onOpen={() => setPicking('portrait')}
              name={recipe.portrait ? portraitStyle(recipe.portrait) : undefined} image={recipe.portrait?.缩略图} onClear={() => setPortrait(null)} />
            <Slot icon={ShirtIcon} label={t('服装')} about={t('衣服、鞋与配饰')} empty={t('未选择服装（沿用人像中的服装）')} onOpen={() => setPicking('costume')}
              name={recipe.costume ? costumeName(recipe.costume) : undefined} image={recipe.costume?.缩略图} onClear={() => setCostume(null)} />
          </>
        )}
      </div>
      {!isCharacter && recipe.costume && promptFamily(apiConfig) === 'flux' && <OutfitWords item={recipe.costume} config={apiConfig} />}
      {!isCharacter && (
        <div className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">{t('我的服装')}</h3>
            <Button size="sm" variant="outline" asChild><Link to="/extractor" search={{ tab: 'outfits' }}><ScanLineIcon />{t('从图片提取')}</Link></Button>
          </div>
          {outfits.length > 0 && (
            <div className="flex min-w-0 gap-3 overflow-x-auto pb-1">
              {outfits.map((outfit) => (
                <div key={outfit.id} className="w-24 shrink-0">
                  <PickTile label={t('选用：{name}', { name: outfit.服装名称 })} name="" note={outfit.服装名称} picked={recipe.costume?.id === outfit.id} onPick={() => setCostume(outfit)} image={outfit.缩略图} aspect="aspect-3/4" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {(aged || shaped) && (
        <div className="grid min-w-0 gap-4 @lg/section:grid-cols-2">
          {aged && (
            <Choice<ModelAge> icon={UserRoundIcon} label={t('模特年龄')} value={set.age ?? 'young'} onChange={(age) => patch({ age: age === 'old' ? 'old' : undefined })}
              hint={ownPrompt(set, promptFamily(apiConfig)) !== undefined ? t('连拍提示词已手动修改，年龄设置不会生效。点提示词的「重置」即可恢复。') : undefined}
              options={[{ value: 'young', label: t('年轻'), note: t('约 20 岁') }, { value: 'old', label: t('年长'), note: t('约 50 岁') }]} />
          )}
          {shaped && (
            <Choice<'adult' | 'drawing'> icon={PersonStandingIcon} label={t('身材比例')} value={set.body ?? 'adult'} onChange={(body) => patch({ body: body === 'drawing' ? 'drawing' : undefined })}
              options={[{ value: 'adult', label: t('成人'), note: '160-175 cm' }, { value: 'drawing', label: t('与白模一致'), note: t('头可能偏大') }]} />
          )}
        </div>
      )}
      {picking && <ReferencePicker key={picking} kind={picking} current={(picking === 'portrait' ? recipe.portrait : picking === 'costume' ? recipe.costume : recipe.character)?.id} onClose={() => setPicking(null)} />}
    </Section>
  )
}
