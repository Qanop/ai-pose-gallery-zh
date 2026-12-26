import type { ReactNode } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { DESCRIPTION_LIMIT } from '@/lib/describe'
import { ARM_POSES, BODY_POSES, descriptionParts, setBodyPose, toggleArmPose } from '@/lib/poseDescription'

/** Free text plus two pickers that write it, for when no model can read the pose from the photo. */
export function PoseDescription({ name, value, onChange, children }: { name: string; value: string; onChange: (value: string) => void; children?: ReactNode }) {
  const parts = descriptionParts(value)
  const bodies = BODY_POSES.map((pose) => t(pose))
  const body = bodies.find((pose) => parts.includes(pose)) ?? ''
  return (
    <div className="grid gap-1.5">
      <Textarea value={value} maxLength={DESCRIPTION_LIMIT.pose} rows={3} className="text-xs" aria-label={t('姿势描述：{name}', { name })} placeholder={t('描述姿势，如：盘腿坐在地上')} onChange={(e) => onChange(e.target.value)} />
      {children}
      <Select value={body} onValueChange={(next) => next && onChange(setBodyPose(value, next, bodies, t('、')))}>
        <SelectTrigger size="sm" className="w-full min-w-0" aria-label={t('身体姿势')}><SelectValue placeholder={t('身体姿势')} /></SelectTrigger>
        <SelectContent>{bodies.map((pose) => <SelectItem key={pose} value={pose}>{pose}</SelectItem>)}</SelectContent>
      </Select>
      <Select value="" onValueChange={(next) => next && onChange(toggleArmPose(value, next, t('、')))}>
        <SelectTrigger size="sm" className="w-full min-w-0" aria-label={t('手臂姿势')}><SelectValue placeholder={t('手臂姿势')} /></SelectTrigger>
        <SelectContent>{ARM_POSES.map((key) => { const pose = t(key); return <SelectItem key={key} value={pose}>{parts.includes(pose) ? `✓ ${pose}` : pose}</SelectItem> })}</SelectContent>
      </Select>
    </div>
  )
}
