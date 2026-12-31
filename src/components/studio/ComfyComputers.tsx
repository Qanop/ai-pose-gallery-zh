import { useEffect, useState, type FormEvent } from 'react'
import { MonitorIcon, PencilIcon, PlusIcon, Trash2Icon, ZapIcon, ZapOffIcon } from 'lucide-react'
import { Field, Section } from '@/components/common/FormSection'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { cn } from '@/lib/utils'
import { type ComfyComputer, type ComfyComputers as State, type ComputerField, loadComfyComputers, saveComfyComputers } from '@/services/comfyComputers'
import { COMFY_SEEN_KEY } from '@/services/comfyWake'
import { useSpaceWork } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

const WRONG: Record<ComputerField, string> = {
  name: '请填写名称',
  url: '地址无法识别。例如：192.0.2.10 或 http://192.0.2.10:8188',
  mac: 'MAC 地址无法识别。例如：00:11:22:33:44:55',
  helper: '地址无法识别。例如：192.0.2.20 或 http://192.0.2.20:11436',
}

/** Which computer runs ComfyUI. Shown only where the dev server answers; a published site connects by address alone. */
export function ComfyComputers() {
  const { isGenerating, batch, activeTask } = useStudio()
  const spaceWork = useSpaceWork()
  const [state, setState] = useState<State | null>(null)
  /** The place in the list that is being edited; the length of the list for a new one. */
  const [editing, setEditing] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => { void loadComfyComputers().then(setState) }, [])
  if (!state) return null
  const { computers, active, locked } = state
  // The running image is on the computer that started it.
  const busy = isGenerating || batch !== null || activeTask !== null || Object.values(spaceWork).some(Boolean)

  const save = async (next: ComfyComputer[], nextActive: number): Promise<ComputerField | undefined> => {
    setSaving(true)
    try {
      const result = await saveComfyComputers(next, nextActive)
      if (!('saved' in result)) {
        if (!result.field || !(result.field in WRONG)) toast.error(result.status === 403 ? t('只能在运行本站的电脑上修改') : t('保存失败'))
        return result.field
      }
      setEditing(null)
      if (result.saved.computers[result.saved.active].url === computers[active].url) {
        setState(result.saved)
        toast.success(t('已保存'))
        return
      }
      // What was found out about the other computer, such as its models and uploaded pictures, is kept in many places.
      localStorage.removeItem(COMFY_SEEN_KEY)
      window.location.reload()
    } catch { toast.error(t('保存失败')) } finally { setSaving(false) }
  }

  return (
    <Section
      title={t('运行 ComfyUI 的电脑')}
      desc={locked ? t('这次启动时用 COMFYUI_URL 指定了地址，因此列表不生效。不带它重新启动 pnpm dev 后即可在这里切换。') : t('图片在这里选中的电脑上生成。切换后立即生效，无需重启。')}
      actions={!locked && editing === null && <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setEditing(computers.length)}><PlusIcon className="size-4" />{t('添加电脑')}</Button>}
      className="@lg/section:grid-cols-1"
    >
      <ul className="grid gap-2">
        {computers.map((computer, index) => {
          const used = index === active && !locked
          if (editing === index) return <li key={index}><ComputerForm computer={computer} saving={saving} onCancel={() => setEditing(null)} onSave={(changed) => save(computers.map((item, place) => (place === index ? changed : item)), active)} /></li>
          return (
            <li key={index} className={cn('flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3', used && 'border-primary')}>
              <MonitorIcon className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium [overflow-wrap:anywhere]">{computer.name}{used && <Badge>{t('使用中')}</Badge>}</p>
                <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{computer.url}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  {computer.wake ? <ZapIcon className="size-3.5" /> : <ZapOffIcon className="size-3.5" />}{computer.wake ? t('睡眠时自动唤醒') : t('不自动唤醒')}
                </p>
              </div>
              {!locked && (
                <div className="flex items-center gap-1">
                  {!used && <Button type="button" size="sm" className="min-h-11" disabled={busy || saving || editing !== null} onClick={() => void save(computers, index)}>{t('使用这台')}</Button>}
                  <Button type="button" variant="ghost" size="icon" className="size-11" disabled={saving || editing !== null || (used && busy)} aria-label={t('编辑：{name}', { name: computer.name })} onClick={() => setEditing(index)}><PencilIcon className="size-4" /></Button>
                  {!used && <Button type="button" variant="ghost" size="icon" className="size-11" disabled={saving || editing !== null} aria-label={t('从列表移除：{name}', { name: computer.name })} onClick={() => {
                    if (window.confirm(t('从列表移除「{name}」？', { name: computer.name }))) void save(computers.filter((_, place) => place !== index), active - (index < active ? 1 : 0))
                  }}><Trash2Icon className="size-4" /></Button>}
                </div>
              )}
            </li>
          )
        })}
        {editing === computers.length && <li><ComputerForm saving={saving} onCancel={() => setEditing(null)} onSave={(added) => save([...computers, added], active)} /></li>}
      </ul>
      {busy && !locked && <p className="text-xs text-muted-foreground">{t('正在生成图片，完成后才能切换电脑。')}</p>}
    </Section>
  )
}

function ComputerForm({ computer, saving, onSave, onCancel }: { computer?: ComfyComputer; saving: boolean; onSave: (computer: ComfyComputer) => Promise<ComputerField | undefined>; onCancel: () => void }) {
  const [name, setName] = useState(computer?.name ?? '')
  const [url, setUrl] = useState(computer?.url ?? '')
  const [mac, setMac] = useState(computer?.wake?.mac ?? '')
  const [helper, setHelper] = useState(computer?.wake?.helper ?? '')
  const [wrong, setWrong] = useState<ComputerField>()
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setWrong(undefined)
    setWrong(await onSave({ name, url, ...((mac.trim() || helper.trim()) && { wake: { ...computer?.wake, mac, helper } }) }))
  }
  const problem = (field: ComputerField) => wrong === field && <p role="alert" className="text-xs text-destructive">{t(WRONG[field])}</p>
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4 rounded-2xl border bg-card p-4 @lg/section:grid-cols-2">
      <Field label={t('名称')} htmlFor="computer-name"><Input id="computer-name" autoFocus maxLength={60} value={name} aria-invalid={wrong === 'name'} placeholder={t('例如：笔记本')} onChange={(event) => setName(event.target.value)} />{problem('name')}</Field>
      <Field label={t('IP 地址')} htmlFor="computer-url" hint={t('局域网或 VPN 内的地址。不写端口时使用 8188。')}><Input id="computer-url" value={url} aria-invalid={wrong === 'url'} placeholder="192.0.2.10:8188" autoCapitalize="none" spellCheck={false} className="font-mono" onChange={(event) => setUrl(event.target.value)} />{problem('url')}</Field>
      <Field label={t('MAC 地址（可选，用于自动唤醒）')} htmlFor="computer-mac" hint={t('在那台 Windows 电脑上运行 ipconfig /all，取有线网卡的“物理地址”。留空则不唤醒。')}><Input id="computer-mac" value={mac} aria-invalid={wrong === 'mac'} placeholder="00:11:22:33:44:55" autoCapitalize="none" spellCheck={false} className="font-mono" onChange={(event) => setMac(event.target.value)} />{problem('mac')}</Field>
      <Field label={t('唤醒助手（可选，不在家时使用）')} htmlFor="computer-helper" hint={t('家中服务器上唤醒代理的地址。唤醒信号不能穿过 VPN，由它在家里代发。')}><Input id="computer-helper" value={helper} aria-invalid={wrong === 'helper'} placeholder="http://192.0.2.20:11436" autoCapitalize="none" spellCheck={false} className="font-mono" onChange={(event) => setHelper(event.target.value)} />{problem('helper')}</Field>
      <div className="flex items-end gap-2">
        <Button type="submit" className="min-h-11" disabled={saving}>{t('保存')}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={onCancel}>{t('取消')}</Button>
      </div>
    </form>
  )
}
