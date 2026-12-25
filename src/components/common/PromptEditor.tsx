import { BookmarkIcon, CheckIcon, CopyIcon, RotateCcwIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { getLang, t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { IMPROVEMENTS, type PromptKind } from '@/lib/promptImprovements'
import { changedLine, hasLine, toggleLine, versionsOf } from '@/lib/promptVersions'
import type { PromptFamily } from '@/lib/shotPrompt'
import { cn } from '@/lib/utils'
import { deletePrompt, recordPrompt, savePrompt, usePromptVersions } from '@/store/promptVersionStore'

interface Props {
  /** Versions are shared by every editor with the same scope. */
  scope: string
  kind: PromptKind
  family: PromptFamily
  value: string
  /** The automatic prompt; Reset goes back to it. */
  automatic: string
  label: string
  rows?: number
  disabled?: boolean
  /** null means: use the automatic prompt again. */
  onChange: (text: string | null) => void
}

/** A prompt with one-click improvements, named versions and history. */
export function PromptEditor({ scope, kind, family, value, automatic, label, rows = 10, disabled, onChange }: Props) {
  const { state } = usePromptVersions()
  const [name, setName] = useState<string | null>(null)
  const { saved, history } = versionsOf(state, scope)
  const current = [...saved, ...history].find((item) => item.text === value)
  const edited = value !== automatic
  /** Edited text goes to the history before something else replaces it. */
  const replace = (text: string | null) => {
    if (edited) void recordPrompt(scope, value)
    onChange(text)
  }
  const save = () => {
    if (!name?.trim()) return
    void savePrompt(scope, value, name.trim())
    toast.success(t('已保存版本：{name}', { name: name.trim() }))
    setName(null)
  }
  const time = (at: number) => new Date(at).toLocaleString(getLang(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Select
          value={current?.id ?? ''}
          disabled={disabled || (!saved.length && !history.length)}
          onValueChange={(id) => { const version = [...saved, ...history].find((item) => item.id === id); if (version) replace(version.text) }}
        >
          <SelectTrigger size="sm" className="w-full min-w-0 bg-background sm:w-64" aria-label={t('提示词版本')}>
            <SelectValue placeholder={saved.length || history.length ? t('版本与历史（{n}）', { n: saved.length + history.length }) : t('还没有保存的版本')} />
          </SelectTrigger>
          <SelectContent className="max-w-[min(90vw,480px)]">
            {saved.length > 0 && <SelectGroup><SelectLabel>{t('已保存')}</SelectLabel>{saved.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectGroup>}
            {history.length > 0 && <SelectGroup><SelectLabel>{t('历史')}</SelectLabel>{history.map((item) => <SelectItem key={item.id} value={item.id}><span className="block truncate">{time(item.createdAt)} · {changedLine(item.text, automatic)}</span></SelectItem>)}</SelectGroup>}
          </SelectContent>
        </Select>
        {name === null ? (
          <Button size="sm" variant="outline" disabled={disabled || !value.trim()} onClick={() => setName(current?.name ?? '')}><BookmarkIcon />{t('保存版本')}</Button>
        ) : (
          <form className="flex min-w-0 items-center gap-1" onSubmit={(e) => { e.preventDefault(); save() }}>
            <Input autoFocus value={name} maxLength={60} placeholder={t('版本名称')} aria-label={t('版本名称')} className="h-8 w-40 bg-background" onChange={(e) => setName(e.target.value)} />
            <Button type="submit" size="icon-sm" disabled={!name.trim()} aria-label={t('保存版本')}><CheckIcon /></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={t('取消')} onClick={() => setName(null)}><XIcon /></Button>
          </form>
        )}
        {current && <Button size="icon-sm" variant="ghost" disabled={disabled} aria-label={t('删除这个版本')} onClick={() => void deletePrompt(current.id)}><Trash2Icon /></Button>}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" disabled={disabled || !edited} onClick={() => replace(null)}><RotateCcwIcon />{t('重置')}</Button>
          <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(value); toast.success(t('已复制')) }}><CopyIcon />{t('复制')}</Button>
        </div>
      </div>
      <Textarea value={value} disabled={disabled} rows={rows} aria-label={label} className="bg-background font-mono text-xs leading-relaxed" onChange={(e) => onChange(e.target.value)} />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('一键改进')}>
        <span className="text-xs text-muted-foreground">{t('一键改进')}</span>
        {IMPROVEMENTS[kind].map((item) => {
          const on = hasLine(value, item[family])
          return (
            <button key={item.label} type="button" aria-pressed={on} disabled={disabled} title={item[family]} onClick={() => onChange(toggleLine(value, item[family]))}
              className={cn('rounded-full px-2.5 py-1 text-xs font-medium transition disabled:opacity-50', on ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:text-foreground')}>
              {on ? '✓' : '+'} {t(item.label)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
