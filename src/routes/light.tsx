import { createFileRoute } from '@tanstack/react-router'
import { LightBoard } from '@/components/light/LightBoard'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { useLightSetups } from '@/store/lightStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/light')({ staticData: { title: '布光解析' }, component: LightPage })

function LightPage() {
  const { apiConfig, hydrated } = useStudio()
  const { state: setups, loaded } = useLightSetups()
  const canRead = useSpaceModel(apiConfig, 'words')
  if (!hydrated || !loaded) return <Skeleton className="h-[calc(100dvh-5rem)] rounded-2xl" />
  return <><h1 className="sr-only">{t('布光解析')}</h1><LightBoard config={apiConfig} setups={setups} canRead={canRead} /></>
}
