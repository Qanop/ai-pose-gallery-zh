import { t } from '@/i18n'
import { lightPlan, type PlanRow } from '@/lib/lightPlan'
import type { LightReading } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'

/** Every lamp, the reflector and the camera with their settings. Beside the 3D set a click shows which one it is. */
export function LightPlan({ light, picked, onPick }: { light: LightReading; picked?: PlanRow['id']; onPick?: (id: PlanRow['id']) => void }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{t('布光参数')}</h4>
      <p className="mt-1 text-xs text-muted-foreground">{t('角度从镜头方向算起，以人物为中心：0° 是相机，90° 是正侧面，180° 是人物身后。左右以画面为准。')}</p>
      <dl className="mt-3 grid gap-2 @lg/section:grid-cols-2">
        {lightPlan(light).map(({ id, name, where, height, distance, kind, power }) => (
          <div key={id} className={cn('relative min-w-0 rounded-xl bg-muted p-3 text-sm ring-inset transition', picked === id && 'ring-2 ring-(--pick)')}>
            <dt className="font-medium">{onPick ? <button type="button" aria-pressed={picked === id} onClick={() => onPick(id)} className="rounded outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring">{name}</button> : name}</dt>
            <dd className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
              {[[t('位置'), where], [t('高度'), height], [t('距离'), distance], [id === 'camera' ? t('镜头') : t('光质'), kind], [t('亮度'), power]].filter(([, value]) => value !== '-').map(([label, value]) => (
                <div key={label} className="contents"><span className="text-muted-foreground">{label}</span><span>{value}</span></div>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
