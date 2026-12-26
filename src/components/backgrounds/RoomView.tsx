import { type KeyboardEvent, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { patchSet, type PoseSet } from '@/lib/photoshoot'
import { bestSpot, floorAt, project, type RoomSpace, type Spot } from '@/lib/room'
import { isSteep } from '@/lib/roomCamera'
import { updatePhotoshoot } from '@/store/photoshootStore'

const PERSON = 1.7
const STEP = 0.2

/** The free place next to a point, if there is one within reach. */
function freeSpot(room: RoomSpace, { x, z }: Spot): Spot | undefined {
  const near = room.free.map(([a, b]) => ({ x: a, z: b, far: Math.hypot(a - x, b - z) })).sort((a, b) => a.far - b.far)[0]
  return near && near.far <= 0.3 ? { x: near.x, z: near.z } : undefined
}

/** The measured scene with a person of 170 cm in it. A click on the floor moves the person there. */
export function RoomView({ set, url, name, space }: { set: PoseSet; url: string; name: string; space: RoomSpace }) {
  const on = set.realSize !== false
  const spot = set.spot ?? bestSpot(space, PERSON)
  const change = (patch: Partial<PoseSet>) => void updatePhotoshoot((state) => patchSet(state, set.id, patch))
  const move = (to: Spot | null) => {
    const free = to && freeSpot(space, to)
    if (free) change({ spot: free })
    else toast.info(t('这里站不下人，请点击空着的地面。'))
  }
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    // A press on Enter has no position.
    if (!e.detail) return
    const box = e.currentTarget.getBoundingClientRect()
    move(floorAt(space, ((e.clientX - box.left) / box.width) * space.width, ((e.clientY - box.top) / box.height) * space.height))
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const [x, z] = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    if (!x && !z) return
    e.preventDefault()
    move({ x: spot.x + x, z: spot.z + z })
  }
  const [px, feet] = project(space, [spot.x, 0, spot.z])
  const [, head] = project(space, [spot.x, PERSON, spot.z])
  const tall = feet - head
  return (
    <div className="grid gap-3 rounded-2xl bg-background p-3 @xl/section:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <button type="button" disabled={!on} onClick={onClick} onKeyDown={onKeyDown} aria-label={t('人物位置：点击地面，或用方向键移动')} className="relative block w-full cursor-crosshair self-start overflow-hidden rounded-xl disabled:cursor-default">
        <img src={url} alt={name} className="block w-full" />
        {on && (
          <svg viewBox={`0 0 ${space.width} ${space.height}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            {space.free.map(([x, z]) => { const [cx, cy] = project(space, [x, 0, z]); return <ellipse key={`${x},${z}`} cx={cx} cy={cy} rx={space.width / 200} ry={space.width / 400} className="fill-white/55" /> })}
            <g transform={`translate(${px} ${head}) scale(${tall / 170})`} className="fill-primary stroke-white" strokeWidth={2} strokeLinejoin="round">
              <ellipse cx={0} cy={168} rx={26} ry={6} className="fill-black/35" stroke="none" />
              <path d="M-13 26 Q-23 27 -24 38 L-27 84 L-20 85 L-16 48 L-15 88 L-14 168 L-3 168 L0 98 L3 168 L14 168 L15 88 L16 48 L20 85 L27 84 L24 38 Q23 27 13 26 Z" />
              <ellipse cx={0} cy={11.5} rx={8.5} ry={11.5} />
            </g>
          </svg>
        )}
      </button>
      <div className="min-w-0 space-y-3 text-sm">
        <label className="flex items-center gap-2 font-medium"><Switch checked={on} onCheckedChange={(value) => change({ realSize: value ? undefined : false })} />{t('按真实尺寸放置人物')}</label>
        <p className="text-xs text-muted-foreground">{on ? t('图中人形高 170 厘米。白点是空着的地面，点击即可移动人物。每个姿势先以 3D 人体放进场景，因此大小与家具相符。') : t('人物大小由图像模型决定，可能显得过大。')}</p>
        {on && (
          <>
            <p className="text-xs text-muted-foreground">{t('镜头高 {eye} 米，地面延伸 {depth} 米，人物距镜头 {far} 米', { eye: space.eye.toFixed(1), depth: space.depth.toFixed(1), far: Math.hypot(spot.x, spot.z).toFixed(1) })}</p>
            <Button size="sm" variant="outline" disabled={!set.spot} onClick={() => change({ spot: undefined })}>{t('自动选择位置')}</Button>
            {set.poses.some((pose) => isSteep(pose.角度)) && <p className="text-xs text-muted-foreground">{t('俯视与仰视会换一个镜头位置重画这个背景，照片中看不到的地方由图像模型补全。每个新视角约需半分钟。')}</p>}
          </>
        )}
      </div>
    </div>
  )
}
