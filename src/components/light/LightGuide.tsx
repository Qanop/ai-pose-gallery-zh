import { t } from '@/i18n'
import { type Gear, lightGuide, type LightReading } from '@/lib/lightSetup'
import { LightPlan } from './LightPlan'

/** The settings of the light, and how to build it in the order of work. */
export function LightGuide({ light, gear }: { light: LightReading; gear: Gear }) {
  return (
    <div className="grid gap-5">
      <LightPlan light={light} />
      <div>
        <h4 className="text-sm font-semibold">{t('怎样布置')}</h4>
        <ol className="mt-3 grid gap-3 @xl/section:grid-cols-2 @4xl/section:grid-cols-3">
          {lightGuide(light, gear).map(({ title, text }, i) => (
            <li key={title} className="min-w-0 rounded-xl bg-muted p-3">
              <div className="flex items-center gap-2 text-sm font-medium"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{i + 1}</span>{title}</div>
              {text.map((line) => <p key={line} className="mt-1.5 text-sm text-muted-foreground">{line}</p>)}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
