import { CheckIcon, ChevronDownIcon, CircleAlertIcon, LoaderCircleIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { activeLoras, fileName, LORA_STRENGTH, lorasFor, loraTitle, modelFile, startStrength, STRONG_TOGETHER, strengthTogether } from '@/lib/loras'
import { cn } from '@/lib/utils'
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
    save((list) => [...list.filter((lora) => lora.file !== file), { file, strength: startStrength(list) }])
    const facts = await readLoraFacts(config.current, file)
    setMadeFor((current) => ({ ...current, [file]: facts.madeFor }))
    if (facts.words) save((list) => list.map((lora) => (lora.file === file && lora.words === undefined ? { ...lora, words: facts.words } : lora)))
  }

  if (!model) return <p className="text-xs text-muted-foreground">{t('这个工作流没有可识别的模型加载节点，不能在这里添加 LoRA。')}</p>
  const remove = (file: string) => save((list) => list.filter((lora) => fileName(lora.file) !== fileName(file)))
  const isChosen = (file: string) => chosen.some((lora) => fileName(lora.file) === fileName(file))
  const active = activeLoras(chosen).length
  return (
    <div className="space-y-2">
      {/* Above the chosen ones, so the open list stays where it is while they are added. */}
      <div className="flex gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={!files?.length}>
            <Button type="button" variant="outline" className="h-9 min-w-0 flex-1 justify-between px-3 text-xs font-normal">
              <span className="truncate">{state === 'loading' && !files ? t('正在读取 LoRA 列表…') : !files?.length ? t('还没有 LoRA 文件') : chosen.length ? t('已选 {n} 个 LoRA，可再添加', { n: chosen.length }) : t('添加 LoRA（可多选）')}</span>
              <ChevronDownIcon className="size-4 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-(--radix-dropdown-menu-trigger-width) overflow-y-auto">
            {files?.map((file) => (
              // The list stays open, so several can be ticked one after another.
              <DropdownMenuCheckboxItem key={file} checked={isChosen(file)} onSelect={(event) => event.preventDefault()} onCheckedChange={(on) => { if (on) void add(file); else remove(file) }} className="min-h-9 gap-2.5 pr-2 text-xs [&>[data-slot=dropdown-menu-checkbox-item-indicator]]:hidden">
                <span aria-hidden className={cn('flex size-4.5 shrink-0 items-center justify-center rounded border', isChosen(file) ? 'border-primary bg-primary' : 'border-foreground/40')}>{isChosen(file) && <CheckIcon className="size-3.5! text-primary-foreground!" />}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">{file.replace(/\.safetensors$/i, '')}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="outline" className="size-9 shrink-0 p-0" disabled={state === 'loading'} aria-label={t('刷新 LoRA 列表')} title={t('刷新 LoRA 列表')} onClick={() => { setState('loading'); void load(true) }}>
          {state === 'loading' ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <RefreshCwIcon className="size-4" />}
        </Button>
      </div>
      {chosen.map((lora) => {
        const name = loraTitle(lora.file)
        const missing = state === 'ready' && !files?.some((file) => fileName(file) === fileName(lora.file))
        const on = lora.on !== false
        return (
          <div key={lora.file} className="space-y-1 rounded-xl border bg-background px-3 py-2">
            <div className="flex items-center gap-2">
              <Switch checked={on} onCheckedChange={(value) => edit(lora.file, { on: value })} aria-label={t('使用 LoRA：{name}', { name })} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={lora.file}>{name}</span>
              <Button type="button" variant="ghost" className="size-9 shrink-0 p-0" aria-label={t('移除 LoRA：{name}', { name })} title={t('移除')} onClick={() => remove(lora.file)}><Trash2Icon className="size-4" /></Button>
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
      {active > 1 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {strengthTogether(chosen) > STRONG_TOGETHER
            ? <span className="text-amber-600 dark:text-amber-400">{t('{n} 个一起使用，强度合计 {sum}，偏强。脸、手或服装走样时请调低。', { n: active, sum: strengthTogether(chosen).toFixed(2) })}</span>
            : t('{n} 个一起使用，强度合计 {sum}。', { n: active, sum: strengthTogether(chosen).toFixed(2) })}
        </p>
      )}
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {state === 'offline' ? t('现在连不上 ComfyUI，点刷新重试。') : t('把 .safetensors 文件放进 ComfyUI 的 models/loras 文件夹，然后点刷新。只有为 {model} 训练的 LoRA 才有效果。', { model: loraTitle(model).replace(/[-_](?:fp|bf|int|q)\d+\w*$/i, '') })}
      </p>
    </div>
  )
}
