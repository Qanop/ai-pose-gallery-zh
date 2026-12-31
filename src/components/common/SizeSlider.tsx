import { t } from '@/i18n'
import type { SheetSize } from './useSheetSize'

/** How large the pictures of a sheet are. A small screen has room for two next to each other anyway. */
export const SizeSlider = ({ min, max, size, setSize, className = '' }: SheetSize & { className?: string }) => (
  <label className={`hidden items-center gap-2 px-2 text-xs text-muted-foreground @3xl:flex ${className}`}>
    {t('大小')}<input type="range" aria-label={t('缩略图大小')} min={min} max={max} step={0.5} value={size} className="w-24 accent-white" onChange={(event) => setSize(Number(event.target.value))} />
  </label>
)
