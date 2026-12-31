import { t } from '@/i18n'
import { lightScene, type StageItem } from '@/lib/lightScene'
import { DAYLIGHT, type LightReading } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'

const COLOR: Record<StageItem['role'], string> = { main: '#fbbf24', fill: '#d4d4d8', rim: '#38bdf8', background: '#a78bfa', camera: '#fafafa' }
const WALL = { bright: '#e4e4e7', middle: '#85858c', dark: '#3f3f46' }
/** Half the length of what stands there, in meters. */
const LONG: Partial<Record<StageItem['kind'], number>> = { softbox: 0.42, window: 0.6, sun: 0.6, reflector: 0.38, flag: 0.38 }

function Gear({ item }: { item: StageItem }) {
  const [x, , z] = item.at, color = COLOR[item.role], long = LONG[item.kind]
  // Turned with the flat side to the person.
  const turn = (Math.atan2(item.aim[2] - z, item.aim[0] - x) * 180) / Math.PI
  if (item.kind === 'camera') return <g transform={`translate(${x} ${z})`} fill={color}><rect x="-0.24" y="-0.08" width="0.48" height="0.3" rx="0.06" /><rect x="-0.1" y="-0.2" width="0.2" height="0.16" rx="0.03" /></g>
  return (
    <g transform={`translate(${x} ${z}) rotate(${turn})`}>
      {long ? <rect x="-0.07" y={-long} width="0.14" height={2 * long} rx="0.06" fill={item.kind === 'flag' ? '#09090b' : color} stroke={item.kind === 'flag' ? '#a1a1aa' : 'none'} strokeWidth="0.04" />
        : <path d="M-0.16-0.13L0.16-0.22V0.22L-0.16 0.13Z" fill={color} />}
    </g>
  )
}

/** The set from above at a glance: the person in the middle, the camera below, and every lamp with its beam. */
export function LightMap({ light, className }: { light: LightReading; className?: string }) {
  const { items, wall } = lightScene(light, DAYLIGHT.includes(light.source) ? 'window' : 'lamp')
  const wide = Math.max(1.5, ...items.map(({ at }) => Math.abs(at[0]))) + 0.4
  const top = -wall - 0.2, bottom = Math.max(2.35, ...items.map(({ at }) => at[2] + 0.4))
  const size = Math.max(2 * wide, bottom - top), left = -size / 2, up = (top + bottom - size) / 2
  return (
    <svg viewBox={`${left} ${up} ${size} ${size}`} role="img" aria-label={t('从上方看灯与相机的位置')} className={cn('block aspect-square bg-[#1d1e22]', className)}>
      <rect x={left} y={-wall - 0.12} width={size} height="0.12" fill={WALL[light.backdrop]} />
      {items.filter(({ kind, role }) => role !== 'camera' && kind !== 'flag').map((item) => {
        const [x, , z] = item.at, [dx, dz] = [item.aim[0] - x, item.aim[2] - z], away = Math.hypot(dx, dz) || 1
        const [nx, nz] = [-dz / away, dx / away], from = LONG[item.kind] ?? 0.12, to = item.role === 'background' ? 0.6 : 0.34
        // On the camera the lamp and the person are in one line.
        return <path key={item.id} fill={COLOR[item.role]} opacity={item.role === 'main' ? 0.3 : 0.16} d={`M${x + nx * from} ${z + nz * from}L${x - nx * from} ${z - nz * from}L${x + dx - nx * to} ${z + dz - nz * to}L${x + dx + nx * to} ${z + dz + nz * to}Z`} />
      })}
      <g fill="#c4bcb4"><ellipse rx="0.3" ry="0.15" /><circle cy="0.03" r="0.15" fill="#efe8e1" /><path d="M-0.05 0.17L0 0.26L0.05 0.17Z" fill="#efe8e1" /></g>
      {items.map((item) => <Gear key={item.id} item={item} />)}
    </svg>
  )
}
