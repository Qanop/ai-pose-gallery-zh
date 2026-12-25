import { DownloadIcon, Trash2Icon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { poseName, t } from '@/i18n'
import type { PoseSet, Shot } from '@/lib/photoshoot'
import { deleteShot, useShotImage } from '@/store/photoshootStore'

export function ShotGallery({ set, shots, onZoom }: { set: PoseSet; shots: Shot[]; onZoom: (url: string) => void }) {
  if (!shots.length) return null
  // Same order as the pose group; shots of removed poses go last.
  const order = new Map(set.poses.map((pose, i) => [pose.id, i]))
  const sorted = [...shots].sort((a, b) => (order.get(a.poseId) ?? Infinity) - (order.get(b.poseId) ?? Infinity) || a.createdAt - b.createdAt)
  return (
    <Section title={t('写真成片（{n}）', { n: shots.length })} className="grid-cols-2 @lg/section:grid-cols-3 @3xl/section:grid-cols-4">
      {sorted.map((shot) => {
        const pose = set.poses.find((item) => item.id === shot.poseId)
        return <ShotCard key={shot.id} shot={shot} name={pose ? poseName(pose) : shot.poseName} onZoom={onZoom} />
      })}
    </Section>
  )
}

function ShotCard({ shot, name, onZoom }: { shot: Shot; name: string; onZoom: (url: string) => void }) {
  const { url, extension } = useShotImage(shot.id)
  return (
    <div className="min-w-0 rounded-2xl bg-background p-2">
      {url ? (
        <button type="button" aria-label={t('放大：{name}', { name })} onClick={() => onZoom(url)} className="block aspect-3/4 w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted">
          <img src={url} alt={name} className="h-full w-full object-contain" />
        </button>
      ) : <Skeleton className="aspect-3/4 rounded-xl" />}
      <div className="mt-2 truncate text-xs font-medium" title={name}>{name}</div>
      <div className="mt-1.5 flex gap-1">
        <Button size="sm" variant="outline" className="flex-1" asChild><a href={url || undefined} download={`photoshoot-${shot.id}.${extension}`}><DownloadIcon />{t('下载')}</a></Button>
        <Button size="icon-sm" variant="ghost" aria-label={t('删除成片：{name}', { name })} onClick={() => { if (window.confirm(t('删除这张成片？此操作无法撤销。'))) void deleteShot(shot.id) }}><Trash2Icon /></Button>
      </div>
    </div>
  )
}
