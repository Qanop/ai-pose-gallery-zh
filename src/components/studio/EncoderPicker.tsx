import { useEffect, useState } from 'react'
import { Field } from '@/components/common/FormSection'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { fileName, modelFile } from '@/lib/loras'
import { encoderFile, encoderFor, encodersFor, encoderTitle } from '@/lib/textEncoder'
import { type EncoderFiles, listEncoders } from '@/services/comfyEncoders'
import { onComfyAwake } from '@/services/comfyWake'
import { useStudio } from '@/store/studioStore'

const OWN = 'own'

/** Chooses the file that reads the prompt, for the model of the current workflow or of another one. */
export function EncoderPicker({ workflow }: { workflow?: string }) {
  const { apiConfig, updateComfyUiParams } = useStudio()
  const { workflowJson: current, encoders } = apiConfig.comfyuiParams
  const workflowJson = workflow ?? current
  const own = encoderFile(workflowJson)
  const chosen = encoderFor(workflowJson, encoders)
  const { baseUrl, apiKey } = apiConfig.providers.comfyui
  const [found, setFound] = useState<EncoderFiles | null>(null)
  useEffect(() => {
    let open = true
    const load = () => void listEncoders(baseUrl, apiKey).then((files) => { if (open) setFound(files) }).catch(() => {})
    load()
    const stop = onComfyAwake(load)
    return () => { open = false; stop() }
  }, [baseUrl, apiKey])

  if (!own || !modelFile(workflowJson)) return null
  const files = encodersFor(own, found?.files ?? []).filter((file) => fileName(file) !== fileName(own))
  const missing = Boolean(chosen && found && !files.some((file) => fileName(file) === fileName(chosen)))
  // A chosen file stays in the list while the computer sleeps.
  const listed = chosen && !files.includes(chosen) ? [chosen, ...files] : files
  const choose = (value: string) => {
    const { [modelFile(workflowJson)]: _old, ...others } = encoders ?? {}
    updateComfyUiParams({ encoders: value === OWN ? others : { ...others, [modelFile(workflowJson)]: value } })
  }
  return (
    <Field label={t('文本编码器（读取提示词）')}>
      <Select value={chosen || OWN} onValueChange={choose}>
        <SelectTrigger className="w-full text-xs" aria-label={t('文本编码器（读取提示词）')}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={OWN} className="text-xs">{t('默认 · {name}', { name: encoderTitle(own) })}</SelectItem>
          {listed.map((file) => <SelectItem key={file} value={file} className="text-xs">{encoderTitle(file)}</SelectItem>)}
        </SelectContent>
      </Select>
      {missing && <p className="mt-1.5 text-xs text-destructive">{t('ComfyUI 中没有这个文件。')}</p>}
      {found && !found.gguf && <p className="mt-1.5 text-xs text-muted-foreground">{t('要使用 .gguf 文件，请先在 ComfyUI 中安装 ComfyUI-GGUF 扩展。')}</p>}
    </Field>
  )
}
