import { Link } from '@tanstack/react-router'
import { IdCardIcon, ShirtIcon, UserRoundIcon, XIcon, type LucideIcon } from 'lucide-react'
import { Field, Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { characterName, costumeName, portraitStyle, t } from '@/i18n'
import { referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { PROVIDER_META, STYLE_PRESETS } from '@/services/aiShared'
import { useStudio } from '@/store/studioStore'

interface SlotProps {
  icon: LucideIcon
  label: string
  to: '/characters' | '/portraits' | '/costumes'
  empty: string
  name?: string
  image?: string
  wide?: boolean
  onClear: () => void
}

function Slot({ icon: Icon, label, to, empty, name, image, wide, onClear }: SlotProps) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl bg-background p-2.5">
      <Link to={to} aria-label={`${label}: ${name || empty}`} className={cn('flex h-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground transition hover:opacity-80', wide ? 'w-36' : 'w-18')}>
        {image ? <img src={referenceImageUrl(image)} alt="" className="h-full w-full object-cover" /> : <Icon className="size-5" />}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className={cn('line-clamp-2 text-sm font-medium', !name && 'text-muted-foreground')}>{name || empty}</div>
        <div className="mt-1.5 flex gap-1">
          <Button variant="outline" size="sm" asChild><Link to={to}>{name ? t('更换') : t('去选择')}</Link></Button>
          {name && <Button variant="ghost" size="icon-sm" aria-label={t('清除{label}', { label })} onClick={onClear}><XIcon /></Button>}
        </div>
      </div>
    </div>
  )
}

export function ModelPanel() {
  const { recipe, apiConfig, setRecipeMode, setCharacter, setPortrait, setCostume, updateApiConfig } = useStudio()
  const isCharacter = recipe.mode === 'character'
  return (
    <Section
      title={t('1. 模特与服装')}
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
      <div className="grid min-w-0 gap-2 @lg/section:grid-cols-2">
        {isCharacter ? (
          <Slot icon={IdCardIcon} label={t('角色卡')} to="/characters" empty={t('未选择角色卡')} wide
            name={recipe.character ? characterName(recipe.character) : undefined} image={recipe.character?.缩略图} onClear={() => setCharacter(null)} />
        ) : (
          <>
            <Slot icon={UserRoundIcon} label={t('人像')} to="/portraits" empty={t('未选择模特')}
              name={recipe.portrait ? portraitStyle(recipe.portrait) : undefined} image={recipe.portrait?.缩略图} onClear={() => setPortrait(null)} />
            <Slot icon={ShirtIcon} label={t('服装')} to="/costumes" empty={t('未选择服装（沿用人像中的服装）')}
              name={recipe.costume ? costumeName(recipe.costume) : undefined} image={recipe.costume?.缩略图} onClear={() => setCostume(null)} />
          </>
        )}
      </div>
      <div className="grid min-w-0 gap-3 @lg/section:grid-cols-2">
        <Field label={t('画面风格')}>
          <Select value={apiConfig.stylePreset} onValueChange={(stylePreset) => updateApiConfig({ stylePreset })}>
            <SelectTrigger className="w-full" aria-label={t('画面风格')}><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(STYLE_PRESETS).map(([key, preset]) => <SelectItem key={key} value={key}>{t(preset.label)}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('生图服务')}>
          <Button variant="outline" className="w-full justify-between" asChild>
            <Link to="/studio"><span className="truncate">{t(PROVIDER_META[apiConfig.activeProvider].name)}</span><span className="text-xs text-muted-foreground">{t('在合成台调整参数')}</span></Link>
          </Button>
        </Field>
      </div>
    </Section>
  )
}
