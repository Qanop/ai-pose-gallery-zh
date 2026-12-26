import { ChevronRightIcon, IdCardIcon, ImageIcon, type LucideIcon, PersonStandingIcon, ShirtIcon, SunMediumIcon, UserRoundIcon } from 'lucide-react'
import { lightOptions } from '@/components/light/lightOptions'
import { characterName, costumeName, portraitStyle, t } from '@/i18n'
import type { PoseSet } from '@/lib/photoshoot'
import { poseThumbPath, referenceImageUrl } from '@/lib/recipeImages'
import { cn } from '@/lib/utils'
import { useLightSetups } from '@/store/lightStore'
import { useStudio } from '@/store/studioStore'
import type { PoseItem } from '@/types/gallery'

interface Row { to: string; icon: LucideIcon; label: string; value: string; image?: string; missing?: boolean }

/** What the burst is made of. A click goes to the step where it is chosen. */
export function SetupSummary({ set, poses }: { set: PoseSet | null; /** The visible ones. */ poses: PoseItem[] }) {
  const { recipe } = useStudio()
  const { state: setups } = useLightSetups()
  const light = set?.light && lightOptions(setups, set.light).find((option) => option.id === set.light?.id)
  const { character, portrait, costume } = recipe
  const rows: Row[] = [
    ...(recipe.mode === 'character'
      ? [{ to: 'shoot-model', icon: IdCardIcon, label: t('角色卡'), value: character ? characterName(character) : t('请选择'), image: character?.缩略图, missing: !character }]
      : [
          { to: 'shoot-model', icon: UserRoundIcon, label: t('模特'), value: portrait ? portraitStyle(portrait) : t('请选择'), image: portrait?.缩略图, missing: !portrait },
          { to: 'shoot-model', icon: ShirtIcon, label: t('服装'), value: costume ? costumeName(costume) : t('沿用人像中的服装'), image: costume?.缩略图 },
        ]),
    ...(set ? [
      { to: 'shoot-scene', icon: ImageIcon, label: t('拍摄场景'), value: set.sceneImage?.name || set.scene || t('默认棚拍背景'), image: set.sceneImage?.url },
      { to: 'shoot-light', icon: SunMediumIcon, label: t('布光'), value: light ? light.name : t('由场景与画风决定'), image: light?.face ?? light?.url },
    ] : []),
    { to: 'shoot-poses', icon: PersonStandingIcon, label: t('姿势选组'), value: poses.length ? t('{n} 个姿势', { n: poses.length }) : t('请选择'), image: poses[0] ? poseThumbPath(poses[0]) : undefined, missing: !poses.length },
  ]
  return (
    <ul className="grid min-w-0 gap-1 rounded-xl bg-background p-1.5">
      {rows.map(({ to, icon: Icon, label, value, image, missing }) => (
        <li key={label} className="min-w-0">
          <button type="button" onClick={() => document.getElementById(to)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} className="flex w-full min-w-0 items-center gap-3 rounded-lg p-1.5 text-left transition hover:bg-muted">
            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">{image ? <img src={referenceImageUrl(image)} alt="" className="h-full w-full object-cover object-top" /> : <Icon className="size-5" />}</span>
            <span className="min-w-0 flex-1"><span className="block text-xs text-muted-foreground">{label}</span><span className={cn('block truncate text-sm font-medium', missing && 'text-amber-700 dark:text-amber-400')}>{value}</span></span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  )
}
