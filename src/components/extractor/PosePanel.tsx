import { Link } from '@tanstack/react-router'
import { CameraIcon, SparklesIcon } from 'lucide-react'
import { Section } from '@/components/common/FormSection'
import type { OpenZoom } from '@/components/common/useImageZoom'
import { useQueue } from '@/components/photoshoot/useQueue'
import type { StartJobs } from '@/components/photoshoot/useStartJobs'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { activeSet, addPoses, createSet, customPose, depthJob, FIRST_PROPOSALS, type PosePhoto, type Proposal, proposalJobs } from '@/lib/photoshoot'
import { poseTitle } from '@/lib/poseDescription'
import { updatePhotoshoot, updatePosePhotos, usePhotoshoot, usePosePhotos } from '@/store/photoshootStore'
import type { ApiConfig } from '@/types/gallery'
import { PhotoDrop } from './PhotoDrop'
import { PoseDescription } from './PoseDescription'
import { ProposalCard } from './ProposalCard'

export interface ExtractPanelProps {
  canGenerate: boolean
  /** Edited prompt; undefined uses the automatic one. */
  /** Own prompt for the model that will really run; it can differ from the one chosen in the studio. */
  templateFor: (config: ApiConfig) => string | undefined
  start: StartJobs
  onZoom: OpenZoom
}

export function PosePanel({ canGenerate, templateFor, start, onZoom }: ExtractPanelProps) {
  const { state: photos, loaded } = usePosePhotos()
  const { state } = usePhotoshoot()
  const { statesOf } = useQueue()
  const set = activeSet(state)
  const untouched = photos.filter((photo) => !photo.proposals.length)
  const patch = (id: string, change: (photo: PosePhoto) => PosePhoto) => updatePosePhotos((list) => list.map((item) => (item.id === id ? change(item) : item)))

  const addChosen = async (photo: PosePhoto, title: string, chosen: Proposal[]) => {
    const earlier = photo.proposals.filter((proposal) => proposal.added).length
    const poses = chosen.map((proposal, i) => {
      const number = earlier + i + 1
      return customPose(proposal.id, number === 1 ? title : `${title} ${number}`, proposal.url, photo.hint)
    })
    let setId = ''
    await updatePhotoshoot((current) => {
      const base = activeSet(current) ? current : createSet(current, crypto.randomUUID(), t('选组 {n}', { n: 1 }))
      setId = activeSet(base)!.id
      return addPoses(base, setId, poses)
    })
    const ids = new Set(chosen.map((proposal) => proposal.id))
    await patch(photo.id, (item) => ({ ...item, proposals: item.proposals.map((proposal) => (ids.has(proposal.id) ? { ...proposal, added: true } : proposal)) }))
    // The mannequin is usable at once; its depth map follows through the queue.
    void start('pose', (config) => poses.map((pose) => depthJob(setId, pose, photo.aspect, config)))
  }

  return (
    <Section
      title={t('从照片提取姿势')}
      desc={t('先用几个词描述姿势，再生成白模候选，选出最接近照片的加入选组，随后自动生成对应深度图。描述会成为姿势名称，并写进连拍提示词。照片会发送给当前的生图服务。')}
      className="@lg/section:grid-cols-1"
      actions={
        <>
          {untouched.length > 1 && (
            <Button size="sm" disabled={!canGenerate} onClick={() => void start('pose', (config) => untouched.flatMap((photo) => proposalJobs(photo, FIRST_PROPOSALS, config, 0, templateFor(config))))}>
              <SparklesIcon />{t('全部生成（{n} 次请求）', { n: untouched.length * FIRST_PROPOSALS })}
            </Button>
          )}
          {state.sets.length > 1 && (
            <Select value={set?.id} onValueChange={(activeId) => void updatePhotoshoot((current) => ({ ...current, activeId }))}>
              <SelectTrigger size="sm" className="max-w-48 bg-background" aria-label={t('加入哪个选组')}><SelectValue /></SelectTrigger>
              <SelectContent>{state.sets.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} ({item.poses.length})</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Button size="sm" variant="outline" asChild><Link to="/photoshoot"><CameraIcon />{t('去连拍')}</Link></Button>
        </>
      }
    >
      <PhotoDrop label={t('点击或拖入姿势照片，可多选')} fallbackName={t('照片姿势')} disabled={!loaded} onAdd={(photo) => updatePosePhotos((list) => [...list, photo])} />
      {photos.map((photo) => {
        const title = poseTitle(photo.hint, photo.name)
        const pending = statesOf((target) => target.kind === 'proposal' && target.photoId === photo.id)
        return (
          <ProposalCard
            key={photo.id}
            photo={photo}
            title={title}
            pending={pending}
            canGenerate={canGenerate}
            addedLabel={t('已加入')}
            addLabel={(n) => t('加入选组并生成深度图（{n}）', { n })}
            onPropose={(count) => void start('pose', (config) => proposalJobs(photo, count, config, pending.length, templateFor(config)))}
            onAdd={(chosen) => void addChosen(photo, title, chosen)}
            onRemove={() => void updatePosePhotos((list) => list.filter((item) => item.id !== photo.id))}
            onZoom={onZoom}
          >
            <PoseDescription name={title} value={photo.hint ?? ''} onChange={(hint) => void patch(photo.id, (item) => ({ ...item, hint }))} />
          </ProposalCard>
        )
      })}
    </Section>
  )
}
