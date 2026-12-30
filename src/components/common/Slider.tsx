interface Props { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (value: number) => void }

export function Slider({ label, value, min, max, step, text, onChange }: Props) {
  return (
    <label className="grid min-h-9 grid-cols-[6.5rem_minmax(0,1fr)_3.25rem] items-center gap-3 text-sm">
      <span className="truncate" title={label}>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} className="h-9 min-w-0 accent-primary" />
      <span className="text-right text-xs tabular-nums text-muted-foreground">{text}</span>
    </label>
  )
}
