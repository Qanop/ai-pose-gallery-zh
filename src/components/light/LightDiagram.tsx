import { t } from '@/i18n'
import { isBounced, type LightReading, mainSide } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'

const CENTER = { x: 130, y: 98 }
/** From above: 0 is the camera at the bottom, 90 the right edge of the picture. */
const at = (deg: number, radius: number) => ({ x: CENTER.x + radius * Math.sin((deg * Math.PI) / 180), y: CENTER.y + radius * Math.cos((deg * Math.PI) / 180) })

function Lamp({ deg, radius, spread, className }: { deg: number; radius: number; spread: number; className: string }) {
  const lamp = at(deg, radius)
  const [a, b] = [at(deg + 90, spread), at(deg - 90, spread)]
  const wide = spread > 14 ? 15 : 6
  return (
    <g className={className}>
      <polygon points={`${lamp.x},${lamp.y} ${a.x},${a.y} ${b.x},${b.y}`} className="opacity-25" />
      <rect x={-wide} y={-4} width={wide * 2} height={8} rx={3} transform={`translate(${lamp.x} ${lamp.y}) rotate(${-deg})`} />
    </g>
  )
}

/** The set seen from above, as photographers draw it. */
export function LightDiagram({ light }: { light: LightReading }) {
  const bounced = isBounced(light)
  const side = mainSide(light)
  const board = bounced ? light.side : side + (Math.abs(side) < 15 ? 150 : 180)
  const fill = bounced || light.even || light.stops < 3.2
  const flag = !fill
  // Close to the camera, where a reflector really stands.
  const boardAt = bounced ? Math.sign(light.side || 1) * 60 : Math.abs(side) < 15 ? 55 : -Math.sign(side) * Math.min(75, Math.max(50, 180 - Math.abs(board)))
  const rims = bounced || light.back === 'none' || (Math.abs(side) >= 60 && (light.back === 'right') === (side > 0) && light.back !== 'both') ? [] : light.back === 'both' ? [-145, 145] : [light.back === 'right' ? 145 : -145]
  const plate = at(boardAt, 48)
  const legend = [
    { color: 'bg-amber-400', text: t('主光') },
    fill ? { color: 'bg-zinc-300 ring-1 ring-foreground/30', text: t('反光板') } : { color: 'bg-zinc-800 ring-1 ring-foreground/30', text: t('黑布') },
    { color: 'bg-foreground', text: t('相机与人物') },
    ...(rims.length ? [{ color: 'bg-sky-400', text: t('轮廓光') }] : []),
  ]
  return (
    <figure className="min-w-0 rounded-xl bg-muted p-3">
      <svg viewBox="0 0 260 206" role="img" aria-label={t('从上方看的布光图')} className="mx-auto block w-full max-w-sm">
        <rect x={50} y={8} width={160} height={5} rx={2} className={cn(light.backdrop === 'bright' ? 'fill-amber-200' : light.backdrop === 'dark' ? 'fill-zinc-700' : 'fill-zinc-400')} stroke="currentColor" strokeOpacity={0.3} />
        <Lamp deg={side} radius={Math.abs(side) < 25 ? 60 : light.hard ? 86 : 66} spread={light.hard ? 9 : 17} className="fill-amber-400" />
        {rims.map((deg) => <Lamp key={deg} deg={deg} radius={72} spread={8} className="fill-sky-400" />)}
        <rect x={-15} y={-2.5} width={30} height={5} rx={1} transform={`translate(${plate.x} ${plate.y}) rotate(${-boardAt})`} className={flag ? 'fill-zinc-800' : 'fill-zinc-200'} stroke="currentColor" strokeOpacity={0.5} />
        <ellipse cx={CENTER.x} cy={CENTER.y} rx={17} ry={8} className="fill-foreground/40" />
        <circle cx={CENTER.x} cy={CENTER.y} r={8} className="fill-foreground" />
        <path d={`M${CENTER.x - 3} ${CENTER.y + 7} L${CENTER.x} ${CENTER.y + 12} L${CENTER.x + 3} ${CENTER.y + 7}Z`} className="fill-foreground" />
        <g transform="translate(130 190)" className="fill-foreground"><rect x={-11} y={-6} width={22} height={14} rx={3} /><rect x={-4} y={-11} width={8} height={6} rx={1} /></g>
      </svg>
      <figcaption className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {legend.map(({ color, text }) => <span key={text} className="flex items-center gap-1.5"><span className={cn('size-2.5 rounded-full', color)} />{text}</span>)}
      </figcaption>
    </figure>
  )
}
