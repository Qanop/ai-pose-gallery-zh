import { createFileRoute, Link } from '@tanstack/react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { currentPlan } from '@/components/swap/currentPlan'
import { PlaceStep } from '@/components/swap/PlaceStep'
import { PhotoStep } from '@/components/swap/PhotoStep'
import { SwapResults } from '@/components/swap/SwapResults'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { useMyScenes } from '@/store/photoshootStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'
import { makeSwap, useSwaps } from '@/store/swapStore'

export const Route = createFileRoute('/swap')({ staticData: { title: '更换背景' }, component: SwapPage })

function SwapPage() {
  const { apiConfig, hydrated } = useStudio()
  const { state, loaded } = useSwaps()
  const { state: scenes, loaded: scenesLoaded } = useMyScenes()
  const ready = useSpaceModel(apiConfig, 'swap')
  if (!hydrated || !loaded || !scenesLoaded) return <Skeleton className="h-[540px] rounded-[22px]" />
  const photos = state.photos.filter((photo) => !photo.hidden)
  const active = photos.find((photo) => photo.id === state.active) ?? photos[0]
  const make = (all: boolean) => {
    const chosen = currentPlan(state, scenes)
    if (!chosen || !active) return
    // Without its own preview, a photo gets the calculated camera with the same changes.
    for (const photo of all ? photos.filter(({ person }) => person !== false) : [active]) makeSwap(apiConfig, photo.id, chosen.plan, chosen.name, chosen.scene)
    setTimeout(() => document.getElementById('swap-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
  }
  return (
    <>
      <PageHeader title={t('更换背景')} description={t('把照片里的人物放进另一个地方，或让原来的地方更美。脸、服装与姿势来自原照片。')} />
      {!ready && (
        <div className="flex flex-wrap items-center gap-3 rounded-[22px] bg-amber-500/15 p-4 text-sm">
          <p className="min-w-0 flex-1 basis-64">{t('这个功能需要 ComfyUI 与 FLUX.2 klein 4B 模型。请在设置中选择 ComfyUI，并确认电脑已开机。')}</p>
          <Button size="sm" variant="outline" asChild><Link to="/settings">{t('打开设置')}</Link></Button>
        </div>
      )}
      <PhotoStep config={apiConfig} photos={photos} active={active} ready={ready} />
      <PlaceStep config={apiConfig} state={state} scenes={scenes} photo={active} count={photos.length} ready={ready} onMake={make} />
      <SwapResults config={apiConfig} results={state.results} photos={state.photos} scenes={scenes} ready={ready} />
    </>
  )
}
