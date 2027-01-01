import {
  ChevronDownIcon, ChevronUpIcon, CircleAlertIcon, CircleCheckIcon, CodeXmlIcon, DownloadIcon, FileUpIcon, LoaderCircleIcon,
  ScanSearchIcon, SlidersHorizontalIcon,
} from 'lucide-react'
import { type ChangeEvent, useMemo, useRef, useState } from 'react'
import { Field, type Fold, Section } from '@/components/common/FormSection'
import { GptSizeFields } from '@/components/studio/GptSizeFields'
import { EncoderPicker } from '@/components/studio/EncoderPicker'
import { LoraPicker } from '@/components/studio/LoraPicker'
import { WorkflowParameters } from '@/components/studio/WorkflowParameters'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { applyWorkflowOverrides, workflowIdentity } from '@/lib/comfyWorkflowParameters'
import { getGptInputFidelity } from '@/lib/gptImageCapabilities'
import { lorasFor, withLoras, withLoraWords } from '@/lib/loras'
import { toast } from '@/lib/notifications'
import { encoderFor, withEncoder } from '@/lib/textEncoder'
import {
  autoDetectComfyMappings, checkComfyWorkflow, type ComfyCheckResult, comfyPresetParams, type ComfyPresetId, COMFYUI_WORKFLOW_TEMPLATES,
  detectComfyUi, fetchComfyObjectInfo, installedComfyPreset, parseComfyWorkflowNodes, PROVIDER_META, STYLE_PRESETS,
} from '@/services/aiGenerator'
import { PIXAI_FLASH_MODEL } from '@/services/pixai'
import { useStudio } from '@/store/studioStore'
import type { ComfyUiParams, DoubaoParams, GeminiParams, GptParams, ImagePassMode, ImageProviderId, PixAiParams, QwenParams } from '@/types/gallery'

const PROVIDER_LIST: ImageProviderId[] = ['gemini', 'gpt', 'qwen', 'doubao', 'pixai', 'comfyui']

interface Props {
  title: string
  fold?: Fold
  /** Written into the exported workflow. */
  prompt: string
  showAdvanced: boolean
  onAdvancedChange: (show: boolean) => void
  onPreview: (url: string) => void
  onUploadingChange: (id: string | null) => void
}

/** Image service, model, workflow and parameters. Shared by the studio and the photoshoot page. */
export function ModelSettings({ title, fold, prompt, showAdvanced, onAdvancedChange, onPreview, onUploadingChange }: Props) {
  const {
    apiConfig, updateApiConfig, updateProviderConfig, updatePixAiParams, updateGptParams, updateGeminiParams, updateQwenParams,
    updateDoubaoParams, updateComfyUiParams,
  } = useStudio()
  const comfyFileInputRef = useRef<HTMLInputElement | null>(null)
  const [showComfyJsonModal, setShowComfyJsonModal] = useState(false)
  const [comfyCheck, setComfyCheck] = useState<(ComfyCheckResult & { info?: string }) | null>(null)
  const [checkingComfy, setCheckingComfy] = useState(false)
  const activeProvider = apiConfig.activeProvider
  const providerMeta = PROVIDER_META[activeProvider]
  const providerCfg = apiConfig.providers[activeProvider]
  const gptCfg = apiConfig.providers.gpt
  const gptModel = gptCfg.model === 'custom' ? gptCfg.customModel.trim() : gptCfg.model
  const supportsInputFidelity = Boolean(getGptInputFidelity(gptModel, 'high') || getGptInputFidelity(gptModel, 'low'))
  const parsedComfyNodes = useMemo(() => parseComfyWorkflowNodes(apiConfig.comfyuiParams.workflowJson), [apiConfig.comfyuiParams.workflowJson])

  const handleSelectComfyPreset = (preset: ComfyUiParams['workflowPreset']) => {
    setComfyCheck(null)
    if (preset === 'custom') {
      updateComfyUiParams({ workflowPreset: 'custom' })
      return
    }
    updateComfyUiParams(comfyPresetParams(preset))
    toast.success(t('已切换为：{label}', { label: t(COMFYUI_WORKFLOW_TEMPLATES[preset].label) }))
  }

  // 自动识别 ComfyUI 地址 + 检测工作流所需节点/模型是否在本机存在
  const handleCheckComfy = async () => {
    setCheckingComfy(true)
    setComfyCheck(null)
    try {
      const cfg = apiConfig.providers.comfyui
      const found = await detectComfyUi(cfg.baseUrl, cfg.apiKey)
      if (!found) {
        setComfyCheck({
          ok: false,
          errors: [
            t('未找到可用的 ComfyUI 服务（已尝试：{url}、127.0.0.1:8000、127.0.0.1:8188）。请确认 ComfyUI 已启动，并检查跨域 (CORS) 设置。', { url: cfg.baseUrl || t('默认地址') }),
          ],
          warnings: [],
          fixes: [],
        })
        return
      }
      if (found.baseUrl !== cfg.baseUrl.trim().replace(/\/+$/, '')) {
        updateProviderConfig('comfyui', { baseUrl: found.baseUrl })
        toast.success(t('已自动识别 ComfyUI 地址：{url}', { url: found.baseUrl }))
      }
      const cp = apiConfig.comfyuiParams
      const result = await checkComfyWorkflow(found.baseUrl, cfg.apiKey, cp.workflowJson, [
        cp.portraitNodeId,
        cp.costumeNodeId,
        cp.poseNodeId,
        cp.stitchedNodeId,
      ])
      // 内置工作流缺模型时，换成参考图数量相同且本机可运行的内置工作流。
      const usable = result.ok || cp.workflowPreset === 'custom' ? null : await installedComfyPreset({
        ...apiConfig, providers: { ...apiConfig.providers, comfyui: { ...cfg, baseUrl: found.baseUrl } },
      }).catch(() => null)
      if (usable) {
        handleSelectComfyPreset(usable)
        setComfyCheck({ ok: true, errors: [], warnings: [], fixes: [t('原工作流的模型未安装，已改用：{label}', { label: t(COMFYUI_WORKFLOW_TEMPLATES[usable].label) })], info: `${found.info}（${found.baseUrl}）` })
        return
      }
      // 自动修复仅用于提交副本，保留导入的原始 API。
      setComfyCheck({ ...result, info: `${found.info}（${found.baseUrl}）` })
    } catch (e) {
      setComfyCheck({ ok: false, errors: [e instanceof Error ? e.message : t('检测失败')], warnings: [], fixes: [] })
    } finally {
      setCheckingComfy(false)
    }
  }

  const handleComfyFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const info = parseComfyWorkflowNodes(text)
      if (!info.valid) {
        toast.error(t(info.error || '工作流 JSON 无效'))
        return
      }
      const detected = autoDetectComfyMappings(text)
      setComfyCheck(null)
      updateComfyUiParams({
        workflowPreset: 'custom',
        workflowJson: text,
        ...detected,
      })
      onAdvancedChange(true)
      toast.success(
        t('已导入工作流：识别到 {images} 个图片节点、{prompts} 个提示词节点', { images: info.imageNodes.length, prompts: info.promptNodes.length })
      )
    } catch {
      toast.error(t('读取 JSON 文件失败'))
    }
  }

  const handleExportComfyJson = async (original = false) => {
    try {
      const cp = apiConfig.comfyuiParams
      const schemas = !original && cp.parameterOverrides?.workflowId === workflowIdentity(cp.workflowJson) ? await fetchComfyObjectInfo(providerCfg.baseUrl, providerCfg.apiKey, cp.workflowJson) : undefined
      const loras = lorasFor(cp.workflowJson, cp.loras)
      const wf = JSON.parse(original ? cp.workflowJson : withEncoder(withLoras(applyWorkflowOverrides(cp.workflowJson, cp.parameterOverrides, schemas), loras), encoderFor(cp.workflowJson, cp.encoders)))
      if (!original && cp.promptNodeId && cp.promptNodeId !== 'none' && wf[cp.promptNodeId]?.inputs) {
        const inputs = wf[cp.promptNodeId].inputs
        for (const field of ['prompt', 'text', 'string', 'positive']) {
          if (typeof inputs[field] === 'string') {
            inputs[field] = withLoraWords(prompt, loras)
            break
          }
        }
      }
      const blob = new Blob([JSON.stringify(wf, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `comfyui-workflow-${Date.now()}.api.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success(t('已导出 ComfyUI API 工作流 JSON'))
    } catch {
      toast.error(t('当前工作流 JSON 格式有误，无法导出'))
    }
  }

  return (
    <>
      <Section
        title={title}
        fold={fold}
        actions={
          <Button variant="ghost" size="sm" onClick={() => onAdvancedChange(!showAdvanced)}>
            <SlidersHorizontalIcon className="size-3.5" />
            {t('高级参数')}
            {showAdvanced ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </Button>
        }
      >
        <Field label={t('接口协议')}>
          <Select
            value={activeProvider}
            onValueChange={(v) => updateApiConfig({ activeProvider: v as ImageProviderId })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROVIDER_LIST.map((pid) => (
                <SelectItem key={pid} value={pid}>
                  {t(PROVIDER_META[pid].name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {activeProvider === 'comfyui' ? (
          <Field label={t('工作流模板 (API 格式)')}>
            <div className="space-y-2">
              <Select
                value={apiConfig.comfyuiParams.workflowPreset}
                onValueChange={(v) =>
                  handleSelectComfyPreset(v as ComfyUiParams['workflowPreset'])
                }
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(COMFYUI_WORKFLOW_TEMPLATES) as ComfyPresetId[]).map((key) => (
                    <SelectItem key={key} value={key} className="text-xs">
                      {t(COMFYUI_WORKFLOW_TEMPLATES[key].label)}
                    </SelectItem>
                  ))}
                  <SelectItem value="custom" className="text-xs">
                    {t('自定义工作流 (已导入 JSON)')}
                  </SelectItem>
                </SelectContent>
              </Select>
              <div className="flex flex-wrap gap-1.5">
                <input
                  ref={comfyFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleComfyFileUpload}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => comfyFileInputRef.current?.click()}
                >
                  <FileUpIcon className="size-3.5" />
                  {t('导入 .json')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setShowComfyJsonModal(true)}
                >
                  <CodeXmlIcon className="size-3.5" />
                  {t('编辑 JSON')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => void handleExportComfyJson()}
                >
                  <DownloadIcon className="size-3.5" />
                  {t('导出 .json')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleCheckComfy}
                  disabled={checkingComfy}
                >
                  {checkingComfy ? (
                    <LoaderCircleIcon className="size-3.5 animate-spin" />
                  ) : (
                    <ScanSearchIcon className="size-3.5" />
                  )}
                  {t('检测本机模型')}
                </Button>
              </div>
              {comfyCheck && (
                <div
                  className={`space-y-1 rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                    comfyCheck.ok
                      ? 'border-emerald-500/40 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
                      : 'border-destructive/40 bg-destructive/10 text-destructive'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {comfyCheck.ok ? (
                      <CircleCheckIcon className="size-3.5" />
                    ) : (
                      <CircleAlertIcon className="size-3.5" />
                    )}
                    {comfyCheck.ok ? t('工作流与本机模型/节点匹配，可以生成') : t('检测未通过')}
                  </div>
                  {comfyCheck.info && <div className="opacity-80">{comfyCheck.info}</div>}
                  {comfyCheck.errors.map((m, i) => (
                    <div key={`e${i}`} className="whitespace-pre-wrap break-all">
                      • {m}
                    </div>
                  ))}
                  {comfyCheck.fixes.map((m, i) => (
                    <div key={`f${i}`} className="break-all">
                      ✓ {m}
                    </div>
                  ))}
                  {comfyCheck.warnings.map((m, i) => (
                    <div key={`w${i}`} className="break-all opacity-80">
                      ! {m}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Field>
        ) : (
          <>
            <Field label={t('模型 ID')}>
              <Select
                value={providerCfg.model}
                onValueChange={(v) => updateProviderConfig(activeProvider, { model: v })}
              >
                <SelectTrigger className="w-full font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providerMeta.models.map((m) => (
                    <SelectItem key={m.value} value={m.value} className="font-mono text-xs">
                      {t(m.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            {providerCfg.model === 'custom' && (
              <Field label={t('自定义模型 ID')}>
                <Input
                  value={providerCfg.customModel}
                  onChange={(e) =>
                    updateProviderConfig(activeProvider, { customModel: e.target.value })
                  }
                  placeholder={t('输入模型 ID')}
                  className="bg-background font-mono text-xs"
                />
              </Field>
            )}
          </>
        )}

        {activeProvider === 'pixai' && <>
          <Field label={t('输出比例')}>
            <Select value={apiConfig.pixaiParams.aspectRatio} onValueChange={(value) => updatePixAiParams({ aspectRatio: value as PixAiParams['aspectRatio'] })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{['1:1', '2:3', '3:2', '3:4', '4:3', '3:5', '5:3', '9:16', '16:9', '1:3', '3:1'].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label={t('分辨率')}>
            <Select value={apiConfig.pixaiParams.size} onValueChange={(value) => updatePixAiParams({ size: value as PixAiParams['size'] })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{['1k', '1.5k'].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label={t('生成模式')} hint={t('可用模式取决于模型和账号，不支持时会显示接口错误')}>
            <Select value={apiConfig.pixaiParams.mode} onValueChange={(value) => updatePixAiParams({ mode: value as PixAiParams['mode'] })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{(providerCfg.model === PIXAI_FLASH_MODEL ? ['default'] : ['default', 'pro', 'ultra']).map((value) => <SelectItem key={value} value={value}>{value === 'default' ? t('模型默认') : value}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {showAdvanced && <>
            {providerCfg.model !== PIXAI_FLASH_MODEL ? <Field label={t('负向提示词')}><Textarea value={apiConfig.pixaiParams.negativePrompt} onChange={(e) => updatePixAiParams({ negativePrompt: e.target.value })} /></Field> : <p className="text-xs text-muted-foreground">{t('Flash 不使用负向提示词。')}</p>}
            <Field label={t('Seed（留空为随机）')}><Input type="number" step="1" value={apiConfig.pixaiParams.seed ?? ''} onChange={(e) => updatePixAiParams({ seed: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
          </>}
        </>}

        <Field label={t('画风预设')}>
          <Select
            value={apiConfig.stylePreset}
            onValueChange={(v) => updateApiConfig({ stylePreset: v })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STYLE_PRESETS).map(([key, info]) => (
                <SelectItem key={key} value={key}>
                  {t(info.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {activeProvider === 'comfyui' && (
          <>
            {!parsedComfyNodes.valid && (
              <div className="col-span-full rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {parsedComfyNodes.error}
              </div>
            )}

            {showAdvanced && <>
            <Field label={t('人像图节点 (LoadImage)')}>
              <Select
                value={apiConfig.comfyuiParams.portraitNodeId}
                onValueChange={(v) => updateComfyUiParams({ portraitNodeId: v })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('不绑定')}</SelectItem>
                  {parsedComfyNodes.imageNodes.map((n) => (
                    <SelectItem key={n.id} value={n.id} className="text-xs">
                      #{n.id} {n.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label={t('服装图节点 (LoadImage)')}>
              <Select
                value={apiConfig.comfyuiParams.costumeNodeId}
                onValueChange={(v) => updateComfyUiParams({ costumeNodeId: v })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('不绑定')}</SelectItem>
                  {parsedComfyNodes.imageNodes.map((n) => (
                    <SelectItem key={n.id} value={n.id} className="text-xs">
                      #{n.id} {n.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label={t('姿势图节点 (LoadImage)')}>
              <Select
                value={apiConfig.comfyuiParams.poseNodeId}
                onValueChange={(v) => updateComfyUiParams({ poseNodeId: v })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('不绑定')}</SelectItem>
                  {parsedComfyNodes.imageNodes.map((n) => (
                    <SelectItem key={n.id} value={n.id} className="text-xs">
                      #{n.id} {n.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label={t('正向提示词节点 (Prompt)')}>
              <Select
                value={apiConfig.comfyuiParams.promptNodeId}
                onValueChange={(v) => updateComfyUiParams({ promptNodeId: v })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('保留工作流原提示词')}</SelectItem>
                  {parsedComfyNodes.promptNodes.map((n) => (
                    <SelectItem key={n.id} value={n.id} className="text-xs">
                      #{n.id} {n.title} ({n.field})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            </>}
          </>
        )}

        {activeProvider === 'comfyui' && (!fold || fold.open) && <Field label={t('LoRA (微调模型)')}><LoraPicker /></Field>}
        {activeProvider === 'comfyui' && (!fold || fold.open) && <EncoderPicker />}

        {activeProvider === 'comfyui' && showAdvanced && <WorkflowParameters onPreview={onPreview} onUploadingChange={onUploadingChange} />}

        {/* 展开的高级协议专属参数 */}
        {showAdvanced && (
          <>
            {activeProvider === 'gemini' && (
              <>
                <Field label={t('Gemini 协议模式')}>
                  <Select
                    value={apiConfig.geminiParams.endpointMode}
                    onValueChange={(v) =>
                      updateGeminiParams({ endpointMode: v as GeminiParams['endpointMode'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="native">Native (:generateContent)</SelectItem>
                      <SelectItem value="openai_chat">OpenAI Chat (/v1/chat/completions)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('宽高比 (aspectRatio)')}>
                  <Select
                    value={apiConfig.geminiParams.aspectRatio}
                    onValueChange={(v) =>
                      updateGeminiParams({ aspectRatio: v as GeminiParams['aspectRatio'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3:4">3:4</SelectItem>
                      <SelectItem value="9:16">9:16</SelectItem>
                      <SelectItem value="1:1">1:1</SelectItem>
                      <SelectItem value="4:3">4:3</SelectItem>
                      <SelectItem value="16:9">16:9</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('分辨率 (imageSize)')}>
                  <Select
                    value={apiConfig.geminiParams.imageSize}
                    onValueChange={(v) =>
                      updateGeminiParams({ imageSize: v as GeminiParams['imageSize'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1K">1K</SelectItem>
                      <SelectItem value="2K">2K</SelectItem>
                      <SelectItem value="4K">4K</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}

            {activeProvider === 'gpt' && (
              <>
                <Field label={t('调用端点 (endpointMode)')}>
                  <Select
                    value={apiConfig.gptParams.endpointMode}
                    onValueChange={(v) =>
                      updateGptParams({ endpointMode: v as GptParams['endpointMode'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="images_edits_json">/v1/images/edits (JSON)</SelectItem>
                      <SelectItem value="responses">/v1/responses</SelectItem>
                      <SelectItem value="chat">/v1/chat/completions</SelectItem>
                      <SelectItem value="images_edits">/v1/images/edits (Multipart)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {apiConfig.gptParams.endpointMode !== 'chat' && (
                  <GptSizeFields model={gptModel} size={apiConfig.gptParams.size} onChange={size => updateGptParams({ size })} />
                )}
                <Field label={t('渲染质量 (quality)')}>
                  <Select
                    value={apiConfig.gptParams.quality}
                    onValueChange={(v) => updateGptParams({ quality: v as GptParams['quality'] })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">high</SelectItem>
                      <SelectItem value="xhigh">xhigh</SelectItem>
                      <SelectItem value="max">max</SelectItem>
                      <SelectItem value="medium">medium</SelectItem>
                      <SelectItem value="low">low</SelectItem>
                      <SelectItem value="auto">auto</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('参考还原度 (input_fidelity)')} hint={supportsInputFidelity ? undefined : t('当前模型使用默认参考还原度，无需设置此参数。')}>
                  <Select
                    disabled={!supportsInputFidelity}
                    value={apiConfig.gptParams.inputFidelity}
                    onValueChange={(v) =>
                      updateGptParams({ inputFidelity: v as GptParams['inputFidelity'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">high</SelectItem>
                      <SelectItem value="low">low</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('背景模式 (background)')}>
                  <Select
                    value={apiConfig.gptParams.background}
                    onValueChange={(v) =>
                      updateGptParams({ background: v as GptParams['background'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">auto</SelectItem>
                      <SelectItem value="transparent">transparent</SelectItem>
                      <SelectItem value="opaque">opaque</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('图片格式 (output_format)')}>
                  <Select
                    value={apiConfig.gptParams.outputFormat}
                    onValueChange={(v) =>
                      updateGptParams({ outputFormat: v as GptParams['outputFormat'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="png">png</SelectItem>
                      <SelectItem value="webp">webp</SelectItem>
                      <SelectItem value="jpeg">jpeg</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}

            {activeProvider === 'qwen' && (
              <>
                <Field label={t('输出尺寸 (size)')}>
                  <Select
                    value={apiConfig.qwenParams.size}
                    onValueChange={(v) => updateQwenParams({ size: v as QwenParams['size'] })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1024*1536">1024*1536</SelectItem>
                      <SelectItem value="928*1664">928*1664</SelectItem>
                      <SelectItem value="1328*1328">1328*1328</SelectItem>
                      <SelectItem value="1664*928">1664*928</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('提示词扩写 (prompt_extend)')}>
                  <div className="flex h-9 items-center justify-between rounded-xl border bg-background px-3">
                    <span className="text-xs text-muted-foreground">
                      {apiConfig.qwenParams.promptExtend ? t('开启') : t('关闭')}
                    </span>
                    <Switch
                      checked={apiConfig.qwenParams.promptExtend}
                      onCheckedChange={(v) => updateQwenParams({ promptExtend: v })}
                    />
                  </div>
                </Field>
                <Field label={t('反向提示词 (negative_prompt)')}>
                  <Input
                    value={apiConfig.qwenParams.negativePrompt}
                    onChange={(e) => updateQwenParams({ negativePrompt: e.target.value })}
                    placeholder={t('低分辨率，多余手指，扭曲')}
                    className="bg-background text-xs"
                  />
                </Field>
              </>
            )}

            {activeProvider === 'doubao' && (
              <>
                <Field label={t('输出尺寸 (size)')}>
                  <Select
                    value={apiConfig.doubaoParams.size}
                    onValueChange={(v) =>
                      updateDoubaoParams({ size: v as DoubaoParams['size'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1728x2304">1728x2304</SelectItem>
                      <SelectItem value="2K">2K</SelectItem>
                      <SelectItem value="4K">4K</SelectItem>
                      <SelectItem value="1440x2560">1440x2560</SelectItem>
                      <SelectItem value="2048x2048">2048x2048</SelectItem>
                      <SelectItem value="2560x1440">2560x1440</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('组图模式 (sequential)')}>
                  <Select
                    value={apiConfig.doubaoParams.sequentialImageGeneration}
                    onValueChange={(v) =>
                      updateDoubaoParams({
                        sequentialImageGeneration:
                          v as DoubaoParams['sequentialImageGeneration'],
                      })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="disabled">{t('disabled (单张)')}</SelectItem>
                      <SelectItem value="auto">{t('auto (组图)')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('返回格式 (response_format)')}>
                  <Select
                    value={apiConfig.doubaoParams.responseFormat}
                    onValueChange={(v) =>
                      updateDoubaoParams({
                        responseFormat: v as DoubaoParams['responseFormat'],
                      })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="b64_json">b64_json</SelectItem>
                      <SelectItem value="url">url</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}

            {activeProvider === 'comfyui' && (
              <>
                <Field label={t('三合一拼图节点 (可选)')}>
                  <Select
                    value={apiConfig.comfyuiParams.stitchedNodeId}
                    onValueChange={(v) => updateComfyUiParams({ stitchedNodeId: v })}
                  >
                    <SelectTrigger className="w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('不绑定')}</SelectItem>
                      {parsedComfyNodes.imageNodes.map((n) => (
                        <SelectItem key={n.id} value={n.id} className="text-xs">
                          #{n.id} {n.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('最长等待时间（秒）')}>
                  <Input
                    type="number"
                    min={60}
                    step={60}
                    value={apiConfig.comfyuiParams.timeoutSec}
                    onChange={(e) =>
                      updateComfyUiParams({ timeoutSec: Math.max(60, Number(e.target.value) || 600) })
                    }
                    className="bg-background text-xs"
                  />
                </Field>
                <Field label={t('随机种子 (seed)')}>
                  <div className="flex h-9 items-center justify-between rounded-xl border bg-background px-3">
                    <span className="text-xs text-muted-foreground">
                      {apiConfig.comfyuiParams.randomizeSeed ? t('每次随机种子') : t('固定工作流种子')}
                    </span>
                    <Switch
                      checked={apiConfig.comfyuiParams.randomizeSeed}
                      onCheckedChange={(v) => updateComfyUiParams({ randomizeSeed: v })}
                    />
                  </div>
                </Field>
              </>
            )}

            {activeProvider !== 'comfyui' && activeProvider !== 'pixai' && (
              <>
                <Field label={t('图片传参方式')}>
                  <Select
                    value={apiConfig.imagePassMode}
                    onValueChange={(v) => updateApiConfig({ imagePassMode: v as ImagePassMode })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="url">URL</SelectItem>
                      <SelectItem value="base64">Base64</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field label={t('附带合成拼图')}>
                  <div className="flex h-9 items-center justify-between rounded-xl border bg-background px-3">
                    <span className="text-xs text-muted-foreground">
                      {apiConfig.sendStitchedSheet ? t('同时发送拼图') : t('仅发单图序列')}
                    </span>
                    <Switch
                      checked={apiConfig.sendStitchedSheet}
                      onCheckedChange={(v) => updateApiConfig({ sendStitchedSheet: v })}
                    />
                  </div>
                </Field>
              </>
            )}
          </>
        )}
      </Section>

      {/* ComfyUI API 工作流 JSON 编辑器弹窗 */}
      <Dialog open={showComfyJsonModal} onOpenChange={setShowComfyJsonModal}>
        <DialogContent className="max-h-[90dvh] w-[95vw] max-w-3xl overflow-y-auto p-4 sm:max-w-3xl">
          <DialogHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pr-8">
            <DialogTitle className="text-base">{t('ComfyUI API 工作流 JSON')}</DialogTitle>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const info = parseComfyWorkflowNodes(apiConfig.comfyuiParams.workflowJson)
                if (!info.valid) {
                  toast.error(t(info.error || '工作流 JSON 无效'))
                  return
                }
                const detected = autoDetectComfyMappings(apiConfig.comfyuiParams.workflowJson)
                updateComfyUiParams(detected)
                toast.success(
                  t('已自动重新识别节点：{images} 个图片节点、{prompts} 个提示词节点', { images: info.imageNodes.length, prompts: info.promptNodes.length })
                )
              }}
            >
              {t('自动识别节点')}
            </Button>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            {t('请在 ComfyUI 设置中开启「启用开发模式选项」，点击菜单中的「导出 (API)」获取 JSON 并粘贴于下方。')}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void handleExportComfyJson(true)}>{t('导出原始 API')}</Button>
          <Textarea
            value={apiConfig.comfyuiParams.workflowJson}
            onChange={(e) =>
              updateComfyUiParams({
                workflowPreset: 'custom',
                workflowJson: e.target.value,
              })
            }
            rows={18}
            className="font-mono text-xs leading-relaxed"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
