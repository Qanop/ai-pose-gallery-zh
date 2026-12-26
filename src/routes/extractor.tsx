import { createFileRoute, Link } from '@tanstack/react-router'
import { ImageIcon, PersonStandingIcon, ShirtIcon } from 'lucide-react'
import { useState } from 'react'
import { Field, Section } from '@/components/common/FormSection'
import { PageHeader } from '@/components/common/PageHeader'
import { PromptEditor } from '@/components/common/PromptEditor'
import { useFold } from '@/components/common/useFold'
import { useImageZoom } from '@/components/common/useImageZoom'
import { BackgroundLibrary } from '@/components/backgrounds/BackgroundLibrary'
import { OutfitPanel } from '@/components/extractor/OutfitPanel'
import { PosePanel } from '@/components/extractor/PosePanel'
import { ScenePhotoPanel } from '@/components/extractor/ScenePhotoPanel'
import { QueueProblems, QueueStatus } from '@/components/photoshoot/QueueStatus'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { outfitTemplate } from '@/lib/outfitExtract'
import { burstBlockers, mannequinTemplate } from '@/lib/photoshoot'
import { angleTemplate } from '@/lib/poseAngles'
import type { PromptKind } from '@/lib/promptImprovements'
import { sceneTemplate } from '@/lib/sceneExtract'
import { type PromptFamily, promptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { PROVIDER_META } from '@/services/aiShared'
import { setExtractPrompt, useExtractPrompts } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig, ImageProviderId } from '@/types/gallery'

const TABS = [
  { id: 'poses', label: '姿势', icon: PersonStandingIcon, kind: 'pose', template: mannequinTemplate, Panel: PosePanel },
  { id: 'outfits', label: '服装', icon: ShirtIcon, kind: 'outfit', template: outfitTemplate, Panel: OutfitPanel },
  { id: 'scenes', label: '场景', icon: ImageIcon, kind: 'scene', template: sceneTemplate, Panel: ScenePhotoPanel },
] as const
type Tab = (typeof TABS)[number]['id']

const promptHelp = (kind: PromptKind) => {
  if (kind === 'pose') return t('用于之后生成的候选。{pose} 会换成描述，{focus} 会换成每张重点核对的部位。', { pose: '{pose}', focus: '{focus}' })
  if (kind === 'outfit') return t('用于之后生成的候选。{outfit} 会换成描述，{style} 会换成所选的服装类型。', { outfit: '{outfit}', style: '{style}' })
  if (kind === 'angle') return t('用于从照片生成其他角度。{view} 会换成镜头角度，{pose} 会换成描述。使用 FLUX.2 时，仰视与部分俯视由白模重绘，不使用此提示词。', { view: '{view}', pose: '{pose}' })
  return t('用于之后生成的候选。{scene} 会换成描述，{lights} 会换成对灯具的处理方式。', { scene: '{scene}', lights: '{lights}' })
}

export const Route = createFileRoute('/extractor')({
  staticData: { title: '参考提取台' },
  validateSearch: (search): { tab?: Tab } => { const tab = TABS.find((item) => item.id === search.tab); return tab ? { tab: tab.id } : {} },
  component: ExtractorPage,
})

function ExtractorPage() {
  const { tab = 'poses' } = Route.useSearch()
  const { recipe, apiConfig, hydrated, activeTask, batch, jobs, isGenerating, updateApiConfig } = useStudio()
  const { state: prompts, loaded } = useExtractPrompts()
  const { start, checking, error } = useStartJobs()
  const zoom = useImageZoom()
  const angleFold = useFold('angle-prompt', false)
  const [used, setUsed] = useState<{ service: string; family: PromptFamily }>()

  if (!hydrated || !loaded) return <Skeleton className="h-[540px] rounded-[22px]" />

  const { kind, template: templateOf, Panel } = TABS.find((item) => item.id === tab)!
  // With ComfyUI the extractor runs an installed workflow of its own, so after the first start the prompt of that model is shown.
  const service = `${apiConfig.activeProvider}:${apiConfig.comfyuiParams.workflowPreset}`
  const family = used?.service === service ? used.family : promptFamily(apiConfig)
  const key = `${kind}:${family}`
  const angleKey = `angle:${family}`
  const automatic = templateOf(family)
  const template = prompts[key]
  const blockers = burstBlockers(recipe, apiConfig).filter((item) => item.kind === 'key')
  const canGenerate = !checking && !blockers.length && (jobs.length > 0 ? batch?.status !== 'cancelling' : !batch && !activeTask && !isGenerating)
  const beginWith = (id: PromptKind): typeof start => async (mode, build) => {
    await start(mode, (config) => {
      const actual = promptFamily(config)
      setUsed({ service, family: actual })
      const own = prompts[`${id}:${actual}`]
      if (own) void recordPrompt(`${id}:${actual}`, own)
      return build(config)
    })
  }
  const templateOfKind = (id: PromptKind) => (config: ApiConfig) => prompts[`${id}:${promptFamily(config)}`]
  const panel = { canGenerate, templateFor: templateOfKind(kind), angleTemplateFor: templateOfKind('angle'), start: beginWith(kind), startAngles: beginWith('angle'), onZoom: zoom.open }

  return (
    <>
      <PageHeader title={t('参考提取台')} description={t('把照片与插画变成可重复使用的姿势、服装和场景参考。')} />
      <nav aria-label={t('提取内容')} className="flex w-full gap-1 rounded-xl bg-muted p-1 sm:w-fit">
        {TABS.map(({ id, label, icon: Icon }) => (
          <Link key={id} to="/extractor" search={{ tab: id }} replace aria-current={tab === id ? 'page' : undefined}
            className={cn('flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm sm:px-5 font-medium transition', tab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
            <Icon className="size-4" />{t(label)}
          </Link>
        ))}
      </nav>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <Panel {...panel} />
          {tab === 'scenes' && <BackgroundLibrary onZoom={zoom.open} />}
          <Section
            title={t('提取提示词')}
            desc={promptHelp(kind)}
            className="@lg/section:grid-cols-1"
          >
            <PromptEditor key={key} scope={key} kind={kind} family={family} value={template ?? automatic} automatic={automatic} label={t('提取提示词')} rows={9} onChange={(text) => void setExtractPrompt(key, text)} />
          </Section>
          {tab === 'poses' && (
            <Section title={t('角度提示词')} desc={promptHelp('angle')} fold={{ ...angleFold, summary: t('用于「我的姿势」的其他角度') }} className="@lg/section:grid-cols-1">
              <PromptEditor key={angleKey} scope={angleKey} kind="angle" family={family} value={prompts[angleKey] ?? angleTemplate(family)} automatic={angleTemplate(family)} label={t('角度提示词')} rows={9} onChange={(text) => void setExtractPrompt(angleKey, text)} />
            </Section>
          )}
        </div>
        <div className="min-w-0 lg:sticky lg:top-16 lg:col-span-4 lg:self-start">
          <Section title={t('生成队列')} desc={t('与连拍共用一个队列，逐张生成。')} className="@lg/section:grid-cols-1">
            {batch ? <QueueStatus /> : (
              <>
                <Field label={t('生图服务')}>
                  <Select value={apiConfig.activeProvider} onValueChange={(value) => updateApiConfig({ activeProvider: value as ImageProviderId })}>
                    <SelectTrigger className="w-full" aria-label={t('生图服务')}><SelectValue /></SelectTrigger>
                    <SelectContent>{(Object.keys(PROVIDER_META) as ImageProviderId[]).map((id) => <SelectItem key={id} value={id}>{t(PROVIDER_META[id].name)}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <p className="text-xs text-muted-foreground">{checking ? t('正在检查 ComfyUI…') : t('目前没有任务。')}</p>
              </>
            )}
            <QueueProblems blockers={batch ? [] : blockers} startError={error} />
          </Section>
        </div>
      </div>
      {zoom.viewer}
    </>
  )
}
