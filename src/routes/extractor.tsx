import { createFileRoute, Link } from '@tanstack/react-router'
import { type ComponentProps, useState } from 'react'
import { Section } from '@/components/common/FormSection'
import { PromptEditor } from '@/components/common/PromptEditor'
import { useImageZoom } from '@/components/common/useImageZoom'
import { ExtractStage, type Kind } from '@/components/extractor/ExtractStage'
import { useOutfitExtraction, useOutfitLibrary } from '@/components/extractor/outfitExtraction'
import { type ExtractPanelProps, usePoseExtraction } from '@/components/extractor/poseExtraction'
import { usePoseLibrary } from '@/components/extractor/poseLibrary'
import { useSceneLibrary } from '@/components/extractor/sceneLibrary'
import { useSceneExtraction } from '@/components/extractor/sceneExtraction'
import { QueueProblems, QueueStatus } from '@/components/photoshoot/QueueStatus'
import { useStartJobs } from '@/components/photoshoot/useStartJobs'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { outfitTemplate } from '@/lib/outfitExtract'
import { burstBlockers, mannequinTemplate } from '@/lib/photoshoot'
import { angleTemplate } from '@/lib/poseAngles'
import type { PromptKind } from '@/lib/promptImprovements'
import { sceneTemplate } from '@/lib/sceneExtract'
import { type PromptFamily, promptFamily } from '@/lib/shotPrompt'
import { PROVIDER_META } from '@/services/aiShared'
import { setExtractPrompt, useExtractPrompts } from '@/store/photoshootStore'
import { recordPrompt } from '@/store/promptVersionStore'
import { useStudio } from '@/store/studioStore'
import type { ApiConfig, ImageProviderId } from '@/types/gallery'

const KINDS = {
  poses: { kind: 'pose', template: mannequinTemplate, useWork: usePoseExtraction, useLibrary: usePoseLibrary },
  outfits: { kind: 'outfit', template: outfitTemplate, useWork: useOutfitExtraction, useLibrary: useOutfitLibrary },
  scenes: { kind: 'scene', template: sceneTemplate, useWork: useSceneExtraction, useLibrary: useSceneLibrary },
} as const

const promptHelp = (kind: PromptKind) => {
  if (kind === 'pose') return t('用于之后生成的候选。{pose} 会换成描述，{focus} 会换成每张重点核对的部位。', { pose: '{pose}', focus: '{focus}' })
  if (kind === 'outfit') return t('用于之后生成的候选。{outfit} 会换成描述，{style} 会换成所选的服装类型。', { outfit: '{outfit}', style: '{style}' })
  if (kind === 'angle') return t('用于从照片生成其他角度。{view} 会换成镜头角度，{pose} 会换成描述。使用 FLUX.2 时，仰视与部分俯视由白模重绘，不使用此提示词。', { view: '{view}', pose: '{pose}' })
  return t('用于之后生成的候选。{scene} 会换成描述，{lights} 会换成对灯具的处理方式。', { scene: '{scene}', lights: '{lights}' })
}

export const Route = createFileRoute('/extractor')({
  staticData: { title: '参考提取台' },
  validateSearch: ({ tab }): { tab?: Kind } => (typeof tab === 'string' && tab in KINDS ? { tab: tab as Kind } : {}),
  component: ExtractorPage,
})

function ExtractorPage() {
  const { tab = 'poses' } = Route.useSearch()
  const { recipe, apiConfig, hydrated, activeTask, batch, jobs, isGenerating, updateApiConfig } = useStudio()
  const { state: prompts, loaded } = useExtractPrompts()
  const { start, checking, error } = useStartJobs()
  const zoom = useImageZoom()
  const navigate = Route.useNavigate()
  const [used, setUsed] = useState<{ service: string; family: PromptFamily }>()

  if (!hydrated || !loaded) return <Skeleton className="h-[calc(100dvh-5rem)] rounded-2xl" />

  const { kind, template: templateOf } = KINDS[tab]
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

  const engine = t(PROVIDER_META[apiConfig.activeProvider].name)
  return (
    <>
      <h1 className="sr-only">{t('参考提取台')}</h1>
      <Kinded
        key={tab} {...panel} kind={tab} onKind={(id) => void navigate({ search: { tab: id }, replace: true })} engine={engine}
        status={(batch || error || blockers.length > 0 || checking) && <>{batch ? <QueueStatus /> : checking && <p className="text-xs text-muted-foreground">{t('正在检查 ComfyUI…')}</p>}<QueueProblems blockers={batch ? [] : blockers} startError={error} /></>}
        enginePanel={(
          <Section title={t('生图服务')} desc={t('与连拍共用一个队列，逐张生成。')}>
            <Select value={apiConfig.activeProvider} onValueChange={(value) => updateApiConfig({ activeProvider: value as ImageProviderId })}>
              <SelectTrigger className="w-full bg-background" aria-label={t('生图服务')}><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(PROVIDER_META) as ImageProviderId[]).map((id) => <SelectItem key={id} value={id}>{t(PROVIDER_META[id].name)}</SelectItem>)}</SelectContent>
            </Select>
            <div><Button size="sm" variant="ghost" className="min-h-9 bg-background" asChild><Link to="/settings">{t('打开设置')}</Link></Button></div>
          </Section>
        )}
        promptPanel={(
          <div className="grid gap-8">
            <Section title={t('提取提示词')} desc={promptHelp(kind)}>
              <PromptEditor key={key} scope={key} kind={kind} family={family} value={template ?? automatic} automatic={automatic} label={t('提取提示词')} rows={12} onChange={(text) => void setExtractPrompt(key, text)} />
            </Section>
            {tab === 'poses' && (
              <Section title={t('角度提示词')} desc={promptHelp('angle')}>
                <PromptEditor key={angleKey} scope={angleKey} kind="angle" family={family} value={prompts[angleKey] ?? angleTemplate(family)} automatic={angleTemplate(family)} label={t('角度提示词')} rows={12} onChange={(text) => void setExtractPrompt(angleKey, text)} />
              </Section>
            )}
          </div>
        )}
      />
      {zoom.viewer}
    </>
  )
}

/** Poses, outfits and scenes work the same; only where the pictures come from and go to differs. Mounted anew for each kind. */
function Kinded(props: ExtractPanelProps & Omit<ComponentProps<typeof ExtractStage>, 'work' | 'library'>) {
  const { useWork, useLibrary } = KINDS[props.kind]
  const work = useWork(props), library = useLibrary(props)
  return <ExtractStage {...props} work={work} library={library} />
}
