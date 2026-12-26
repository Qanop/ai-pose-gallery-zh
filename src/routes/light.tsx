import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { PageHeader } from '@/components/common/PageHeader'
import { useImageZoom } from '@/components/common/useImageZoom'
import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { LightCard } from '@/components/light/LightCard'
import { LightPresets } from '@/components/light/LightPresets'
import { PicturePicker } from '@/components/light/PicturePicker'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import type { Gear } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'
import { readLightOf, updateLightSetups, useLightSetups } from '@/store/lightStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/light')({ staticData: { title: '布光解析' }, component: LightPage })

const GEAR: { id: Gear; label: string }[] = [{ id: 'window', label: '窗户' }, { id: 'lamp', label: '灯或闪光灯' }]

function LightPage() {
  const { apiConfig, hydrated } = useStudio()
  const { state: setups, loaded } = useLightSetups()
  const canRead = useSpaceModel(apiConfig, 'words')
  const [gear, setGear] = useState<Gear>('window')
  const zoom = useImageZoom()
  if (!hydrated || !loaded) return <Skeleton className="h-[540px] rounded-[22px]" />
  const add = async ({ name, url }: { name: string; url: string }) => {
    const id = crypto.randomUUID()
    await updateLightSetups((list) => [{ id, name, url }, ...list])
    void readLightOf(apiConfig, id, 'goal', url)
  }
  return (
    <>
      <PageHeader title={t('布光解析')} description={t('加入喜欢的照片，了解它的光是怎样布置的，并让自己的照片接近这种效果。')} />
      <Section title={t('参考照片')} desc={t('人脸清晰可见时方向最准确。照片会发送给你的 ComfyUI 解析，结果只保存在浏览器中。')} className="@lg/section:grid-cols-1">
        <PhotoDrop label={t('点击或拖入喜欢的照片，可多选')} fallbackName={t('布光')} onAdd={add} />
        <div><PicturePicker onPick={(picture) => void add(picture)} /></div>
      </Section>
      <LightPresets onZoom={zoom.open} onAdd={({ name, url, reading }) => void updateLightSetups((list) => [{ id: crypto.randomUUID(), name, url, reading }, ...list])} />
      {setups.length > 0 && (
        <Section
          title={t('我的布光（{n}）', { n: setups.length })}
          className="@lg/section:grid-cols-1"
          actions={
            <div role="group" aria-label={t('手边有什么')} className="grid grid-cols-2 rounded-lg bg-background p-0.5 text-xs">
              {GEAR.map(({ id, label }) => (
                <button key={id} type="button" aria-pressed={gear === id} onClick={() => setGear(id)} className={cn('min-h-8 rounded-md px-3 font-medium transition', gear === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{t(label)}</button>
              ))}
            </div>
          }
        >
          {setups.map((setup) => <LightCard key={setup.id} setup={setup} config={apiConfig} canRead={canRead} gear={gear} onZoom={zoom.open} />)}
        </Section>
      )}
      {zoom.viewer}
    </>
  )
}
