import type { LucideIcon } from 'lucide-react'
import { useContext, useId } from 'react'
import { cn } from '@/lib/utils'
import { InPanel } from './inPanel'

interface Props<T extends string | number> {
  icon?: LucideIcon
  label: string
  /** What the setting does. */
  hint?: string
  value: T
  options: readonly { value: T; label: string; note?: string }[]
  onChange: (value: T) => void
}

/** A setting with few options, all of them visible. */
export function Choice<T extends string | number>({ icon: Icon, label, hint, value, options, onChange }: Props<T>) {
  const id = useId()
  // On a stage only the button that starts the work is bright.
  const chosen = useContext(InPanel) ? 'bg-white/16 text-foreground' : 'bg-primary text-primary-foreground'
  return (
    <div className="grid min-w-0 content-start gap-2">
      <div id={id} className="flex items-center gap-2 text-sm font-medium">{Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}{label}</div>
      <div role="group" aria-labelledby={id} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-background p-1">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}
            className={cn('min-h-10 min-w-0 rounded-lg px-2 py-1.5 text-sm font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-ring', option.value === value ? chosen : 'text-muted-foreground hover:text-foreground')}>
            {option.label}
            {option.note && <span className="block text-xs font-normal opacity-75">{option.note}</span>}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
