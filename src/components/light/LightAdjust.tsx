import { Bar } from '@/components/editor/Bar'
import { Tabs } from '@/components/editor/parts'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { t } from '@/i18n'
import { type LightReading, SOURCES, sourceText } from '@/lib/lightSetup'

const round = (value: number, step: number) => Math.round(value / step) * step || 0
const signed = (value: number) => `${value > 0 ? '+' : ''}${value}°`

/** Every property of a light, for when it was read wrong or a slightly different one is wanted. */
export function LightAdjust({ light, onChange }: { light: LightReading; onChange: (next: Partial<LightReading>) => void }) {
  return (
    <div className="grid gap-5">
      <label className="grid gap-2 text-sm font-medium">{t('光源')}
        <Select value={light.source} onValueChange={(source) => onChange({ source: source as LightReading['source'] })}>
          <SelectTrigger className="w-full min-w-0 bg-background" aria-label={t('光源')}><SelectValue /></SelectTrigger>
          <SelectContent>{SOURCES.map((id) => <SelectItem key={id} value={id}>{sourceText(id)}</SelectItem>)}</SelectContent>
        </Select>
      </label>
      <Tabs label={t('软硬')} options={[{ id: 'soft', label: '柔光' }, { id: 'hard', label: '硬光' }] as const} value={light.hard ? 'hard' : 'soft'} onPick={(id) => onChange({ hard: id === 'hard' })} />
      <div>
        <label className="mb-3 flex min-h-9 items-center justify-between gap-3 text-sm font-medium">{t('均匀正面光')}<Switch checked={light.even} onCheckedChange={(even) => onChange({ even })} /></label>
        {!light.even && <Bar label={t('左右方向')} value={round(light.side, 5)} min={-180} max={180} step={5} text={signed(round(light.side, 5))} reset={0} onChange={(side) => onChange({ side })} />}
        {!light.even && <Bar label={t('高度')} value={round(light.height, 5)} min={-45} max={75} step={5} text={signed(round(light.height, 5))} reset={0} onChange={(height) => onChange({ height })} />}
        <Bar label={t('明暗差')} value={round(light.stops, 0.5)} min={0} max={5} step={0.5} text={t('{n} 档', { n: round(light.stops, 0.5) })} reset={2} onChange={(stops) => onChange({ stops })} />
      </div>
      <div className="grid gap-2"><span className="text-sm font-medium">{t('身后的光')}</span>
        <Tabs label={t('身后的光')} options={[{ id: 'none', label: '无' }, { id: 'left', label: '左侧' }, { id: 'right', label: '右侧' }, { id: 'both', label: '两侧' }] as const} value={light.back} onPick={(back) => onChange({ back })} />
      </div>
      <div className="grid gap-2"><span className="text-sm font-medium">{t('背景的亮度')}</span>
        <Tabs label={t('背景的亮度')} options={[{ id: 'dark', label: '比人物暗' }, { id: 'middle', label: '相近' }, { id: 'bright', label: '比人物亮' }] as const} value={light.backdrop} onPick={(backdrop) => onChange({ backdrop })} />
      </div>
    </div>
  )
}
