import type { LightReading } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'
import { LightBall } from './LightBall'
import { LightMap } from './LightMap'
import { LightModel } from './LightModel'

/** One light at a glance: the clay model (or the photo it was read from), the gray ball, and where the lamps stand. */
export function LightSample({ light, photo, wide, className }: { light?: LightReading; photo?: string; /** The small ones stand beside the large one instead of below it. */ wide?: boolean; className?: string }) {
  const large = cn('h-full min-h-0 w-full', light && (wide ? 'row-span-2' : 'col-span-2'))
  return (
    <span className={cn('grid gap-0.5 overflow-hidden', light && (wide ? 'aspect-3/2 grid-cols-[2fr_1fr] grid-rows-2' : 'aspect-2/3 grid-cols-2 grid-rows-[2fr_1fr]'), !light && (wide ? 'aspect-3/2' : 'aspect-2/3'), className)}>
      {photo ? <img src={photo} alt="" loading="lazy" className={cn(large, 'object-cover object-top')} /> : light && <LightModel light={light} className={large} />}
      {light && <><LightBall light={light} className="aspect-auto h-full min-h-0 w-full object-cover" /><LightMap light={light} className="aspect-auto h-full min-h-0 w-full" /></>}
    </span>
  )
}
