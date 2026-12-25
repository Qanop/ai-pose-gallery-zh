import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { ARM_POSES, BODY_POSES, descriptionParts, setBodyPose, toggleArmPose } from '@/lib/poseDescription'

/** Free text plus two pickers that write it, because no installed model can read the pose from the photo. */
export function PoseDescription({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const parts = descriptionParts(value)
  const bodies = BODY_POSES.map((pose) => t(pose))
  const body = bodies.find((pose) => parts.includes(pose)) ?? ''
  return (
    <div className="grid gap-1.5">
      <Input value={value} maxLength={200} aria-label={t('姿势描述：{name}', { name })} placeholder={t('描述姿势，如：盘腿坐在地上')} onChange={(e) => onChange(e.target.value)} />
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
