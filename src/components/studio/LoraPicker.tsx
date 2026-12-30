import { CircleAlertIcon, LoaderCircleIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { fileName, LORA_STRENGTH, lorasFor, loraTitle, modelFile } from '@/lib/loras'
import { listLoras, readLoraFacts } from '@/services/comfyLoras'
import { onComfyAwake, wakeComfy } from '@/services/comfyWake'
import { useStudio } from '@/store/studioStore'
import type { LoraChoice } from '@/types/gallery'

/** Chooses LoRA files of this ComfyUI for the model of the current workflow, or of another one. */
export function LoraPicker({ workflow }: { workflow?: string }) {
  const { apiConfig, updateComfyUiParams } = useStudio()
  const { workflowJson: current, loras: saved } = apiConfig.comfyuiParams
  const workflowJson = workflow ?? current
  const { baseUrl, apiKey } = apiConfig.providers.comfyui
  const model = modelFile(workflowJson)
  const chosen = lorasFor(workflowJson, saved)
  const [files, setFiles] = useState<string[] | null>(null)
  const [state, setState] = useState<'loading' | 'offline' | 'ready'>('loading')
  const [madeFor, setMadeFor] = useState<Record<string, string>>({})
  const config = useRef(apiConfig)
  useEffect(() => { config.current = apiConfig })

  // Opening the page only looks; the button also wakes the computer.
  const load = useCallback(async (wake = false) => {
    try {
      if (wake) await wakeComfy(baseUrl)
      setFiles(await listLoras(config.current))
      setState('ready')
    } catch { setState('offline') }
  }, [baseUrl, apiKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void load()
    return onComfyAwake(() => void load())
  }, [load])

  const save = (change: (list: LoraChoice[]) => LoraChoice[]) => {
    const { loras } = config.current.comfyuiParams
    updateComfyUiParams({ loras: { ...loras, [model]: change(loras?.[model] ?? []) } })
  }
  const edit = (file: string, patch: Partial<LoraChoice>) => save((list) => list.map((lora) => (lora.file === file ? { ...lora, ...patch } : lora)))
  const add = async (file: string) => {
    save((list) => [...list.filter((lora) => lora.file !== file), { file, strength: LORA_STRENGTH.start }])
    const facts = await readLoraFacts(config.current, file)
    setMadeFor((current) => ({ ...current, [file]: facts.madeFor }))
    if (facts.words) save((list) => list.map((lora) => (lora.file === file && lora.words === undefined ? { ...lora, words: facts.words } : lora)))
  }

  if (!model) return <p className="text-xs text-muted-foreground">{t('这个工作流没有可识别的模型加载节点，不能在这里添加 LoRA。')}</p>
  const free = files?.filter((file) => !chosen.some((lora) => fileName(lora.file) === fileName(file))) ?? []
  return (
    <div className="space-y-2">
      {chosen.map((lora) => {
        const name = loraTitle(lora.file)
        const missing = state === 'ready' && !files?.some((file) => fileName(file) === fileName(lora.file))
        const on = lora.on !== false
        return (
          <div key={lora.file} className="space-y-1 rounded-xl border bg-background px-3 py-2">
            <div className="flex items-center gap-2">
              <Switch checked={on} onCheckedChange={(value) => edit(lora.file, { on: value })} aria-label={t('使用 LoRA：{name}', { name })} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={lora.file}>{name}</span>
              <Button type="button" variant="ghost" className="size-9 shrink-0 p-0" aria-label={t('移除 LoRA：{name}', { name })} title={t('移除')} onClick={() => save((list) => list.filter((item) => item.file !== lora.file))}><Trash2Icon className="size-4" /></Button>
            </div>
            {missing && <p className="flex items-start gap-1.5 text-xs text-destructive"><CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />{t('ComfyUI 中没有这个文件。')}</p>}
            {madeFor[lora.file] && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('文件标注的适用模型：{model}', { model: madeFor[lora.file] })}</p>}
            <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs ${on ? '' : 'opacity-50'}`}>
              <label htmlFor={`lora-strength-${name}`}>{t('强度')}</label>
              <span className="flex items-center gap-3">
                <input id={`lora-strength-${name}`} type="range" min={LORA_STRENGTH.min} max={LORA_STRENGTH.max} step={LORA_STRENGTH.step} value={lora.strength} disabled={!on} onChange={(e) => edit(lora.file, { strength: Number(e.target.value) })} className="h-9 min-w-0 flex-1 accent-primary" />
                <span className="w-8 text-right tabular-nums">{lora.strength.toFixed(2)}</span>
              </span>
              <label htmlFor={`lora-words-${name}`}>{t('触发词')}</label>
              <Input id={`lora-words-${name}`} value={lora.words ?? ''} disabled={!on} onChange={(e) => edit(lora.file, { words: e.target.value })} placeholder={t('LoRA 页面注明时才需要')} className="h-9 text-xs" />
            </div>
          </div>
        )
      })}
      <div className="flex gap-1.5">
        <Select value="" onValueChange={(file) => void add(file)} disabled={!free.length}>
          <SelectTrigger className="w-full text-xs" aria-label={t('添加 LoRA')}>
            <SelectValue placeholder={state === 'loading' ? t('正在读取 LoRA 列表…') : free.length ? t('添加 LoRA') : files?.length ? t('已全部添加') : t('还没有 LoRA 文件')} />
          </SelectTrigger>
          <SelectContent>{free.map((file) => <SelectItem key={file} value={file} className="text-xs">{file.replace(/\.safetensors$/i, '')}</SelectItem>)}</SelectContent>
        </Select>
        <Button type="button" variant="outline" className="size-9 shrink-0 p-0" disabled={state === 'loading'} aria-label={t('刷新 LoRA 列表')} title={t('刷新 LoRA 列表')} onClick={() => { setState('loading'); void load(true) }}>
          {state === 'loading' ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <RefreshCwIcon className="size-4" />}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {state === 'offline' ? t('现在连不上 ComfyUI，点刷新重试。') : t('把 .safetensors 文件放进 ComfyUI 的 models/loras 文件夹，然后点刷新。只有为 {model} 训练的 LoRA 才有效果。', { model: loraTitle(model).replace(/[-_](?:fp|bf|int|q)\d+\w*$/i, '') })}
      </p>
    </div>
  )
}
