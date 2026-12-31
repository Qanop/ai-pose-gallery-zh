import { ChevronDownIcon } from 'lucide-react'
import { type ReactNode, useContext } from 'react'
import { cn } from '@/lib/utils'
import { InPanel } from './inPanel'

export interface Fold {
  open: boolean
  onToggle: () => void
  /** Shown instead of the description while the section is closed. */
  summary: string
}

// 设置页的分组卡片
export function Section({ id, step, title, desc, actions, fold, children, className }: { id?: string; /** Its place in a series of steps. */ step?: number; title: string; desc?: string; actions?: ReactNode; fold?: Fold; children: ReactNode; className?: string }) {
  const inPanel = useContext(InPanel)
  if (inPanel) return (
    <section id={id} className="@container/section min-w-0">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {desc && <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-pretty text-muted-foreground">{desc}</p>}
      {actions && <div className="mt-4 flex flex-wrap items-center gap-1.5">{actions}</div>}
      <div className={cn('mt-5 grid min-w-0 gap-5', className)}>{children}</div>
    </section>
  )
  const closed = fold !== undefined && !fold.open
  const text = closed ? fold.summary : desc
  return (
    <section id={id} className="@container/section min-w-0 scroll-mt-16 rounded-[22px] bg-muted p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-base font-semibold">
            {fold ? (
              <button type="button" aria-expanded={fold.open} onClick={fold.onToggle} className="-my-2 flex min-h-11 items-center gap-2 py-2 text-left">
                <ChevronDownIcon className={cn('size-4 shrink-0 transition-transform motion-reduce:transition-none', closed && '-rotate-90')} />{title}
              </button>
            ) : step === undefined ? title : (
              <span className="flex items-center gap-2.5"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">{step}</span>{title}</span>
            )}
          </h2>
          {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
        </div>
        {actions && !closed && <div className="flex max-w-full flex-wrap items-center gap-1.5 [&>div]:flex-wrap">{actions}</div>}
      </div>
      <div className={cn('mt-4 grid min-w-0 gap-4 @lg/section:grid-cols-2', className, closed && 'hidden')}>{children}</div>
    </section>
  )
}

// 表单项：标签 + 输入框 + 提示
export function Field({ label, htmlFor, hint, badge, children }: { label: string; htmlFor?: string; hint?: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-2">
      <div className="flex min-h-5 flex-wrap items-center gap-2">
        <label htmlFor={htmlFor} className="text-sm leading-snug font-medium select-none [overflow-wrap:anywhere]">
          {label}
        </label>
        {badge}
      </div>
      <div className="min-w-0 [&_button[role=combobox]]:min-w-0 [&_button[role=combobox]]:bg-background [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:overflow-hidden [&_input]:bg-background">{children}</div>
      {hint && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{hint}</p>}
    </div>
  )
}
