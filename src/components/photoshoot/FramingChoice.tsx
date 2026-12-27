import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { frameCut, type Framing, FRAMINGS } from '@/lib/framing'
import { cn } from '@/lib/utils'

const framingText = (framing: Framing) => ({
  knees: t('七分身（膝盖以上）'), waist: t('半身（腰部以上）'), close: t('特写（头与肩）'), face: t('脸部特写'), top: t('细节：上衣（胸前）'), belt: t('细节：腰部'), skirt: t('细节：裙子与短裤（胯部）'), legs: t('细节：腿部（丝袜与长裤）'), shoes: t('细节：鞋子'),
})[framing]

const BODY = 'M-13 26 Q-23 27 -24 38 L-27 84 L-20 85 L-16 48 L-15 88 L-14 168 L-3 168 L0 98 L3 168 L14 168 L15 88 L16 48 L20 85 L27 84 L24 38 Q23 27 13 26 Z'
const FIGURE = { x: 67.5, y: 17, size: 23, hips: { x: 67.5, y: 98 }, feet: [{ x: 59, y: 166 }, { x: 76, y: 166 }] }
const PAGE = { width: 135, height: 180 }

/** What part of a standing person is in the picture, cut in the same way as the real shot. */
export function FramingFigure({ framing, className }: { framing?: Framing; className?: string }) {
  const cut = framing ? frameCut(framing, FIGURE, PAGE.width, PAGE.height, PAGE.width / PAGE.height) : { x: 3, y: 3, width: 129, height: 174 }
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} aria-hidden className={className}>
      <g transform="translate(67.5 5)" className="fill-current opacity-60"><path d={BODY} /><ellipse cx={0} cy={11.5} rx={8.5} ry={11.5} /></g>
      <rect {...cut} rx={4} className="fill-emerald-500/40 stroke-emerald-500" strokeWidth={6} />
    </svg>
  )
}

interface Props {
  label: string
  /** Undefined shows the placeholder instead of a choice. */
  value?: Framing | 'full'
  onChange: (framing?: Framing) => void
}

export function FramingSelect({ label, value, placeholder, onChange, className }: Props & { placeholder?: string; className?: string }) {
  return (
    <Select value={value ?? ''} onValueChange={(next) => next && onChange(FRAMINGS.find((framing) => framing === next))}>
      <SelectTrigger size="sm" className={className} aria-label={label}><SelectValue placeholder={placeholder ?? label} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="full"><FramingFigure className="h-6 w-auto overflow-visible" />{t('全身')}</SelectItem>
        {FRAMINGS.map((framing) => <SelectItem key={framing} value={framing}><FramingFigure framing={framing} className="h-6 w-auto overflow-visible" />{framingText(framing)}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** All sizes at once, each with a drawing. */
export function FramingTiles({ label, value, onChange }: Props) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {[undefined, ...FRAMINGS].map((framing) => {
        const on = (framing ?? 'full') === value
        return (
          <button key={framing ?? 'full'} type="button" aria-pressed={on} onClick={() => onChange(framing)} className={cn('flex min-w-0 flex-col items-center gap-1.5 rounded-lg bg-muted p-2 text-center text-xs leading-tight ring-inset transition', on ? 'font-medium ring-3 ring-emerald-500' : 'text-muted-foreground hover:text-foreground hover:ring-2 hover:ring-foreground/40')}>
            <FramingFigure framing={framing} className="h-20 w-auto overflow-visible" />
            <span>{framing ? framingText(framing) : t('全身')}</span>
          </button>
        )
      })}
    </div>
  )
}
