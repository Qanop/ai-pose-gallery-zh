import { CheckIcon } from 'lucide-react'
import { t } from '@/i18n'
import type { Cleanup } from '@/lib/sceneExtract'
import { cn } from '@/lib/utils'

const CLEANUP: { kind: Cleanup; label: string }[] = [{ kind: 'lights', label: '灯具与线缆' }, { kind: 'clutter', label: '杂物' }, { kind: 'text', label: '文字与标志' }]

/** What else leaves the picture besides people. */
export function CleanupChoice({ value, onChange }: { value: Cleanup[]; onChange: (value: Cleanup[]) => void }) {
  return (
    <div role="group" aria-label={t('除人物外还要移除')} className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-muted-foreground">{t('还要移除')}</span>
      {CLEANUP.map(({ kind, label }) => {
        const on = value.includes(kind)
        return (
          <button key={kind} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((item) => item !== kind) : [...value, kind])}
            className={cn('flex min-h-8 items-center gap-1 rounded-full border px-2.5 font-medium transition', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
            {on && <CheckIcon className="size-3" />}{t(label)}
          </button>
        )
      })}
    </div>
  )
}
