// Ready-made lights. All pictures show the same pose, outfit and room, so only the light differs.
import { t } from '@/i18n'
import { DEFAULT_LIGHT, type LightReading, type LightSetup } from '@/lib/lightSetup'

const READINGS = {
  window: { source: 'window', side: -50, height: 25, stops: 2 },
  bright: { source: 'window', side: -40, height: 25, stops: 1, backdrop: 'bright' },
  sun: { source: 'sun', hard: true, side: -40, height: -20, stops: 1.5, back: 'right', backdrop: 'bright' },
  even: { source: 'softbox', even: true, side: 0, height: 10, stops: 0.5, backdrop: 'bright' },
  beauty: { source: 'softbox', side: 0, height: 40, stops: 1 },
  rembrandt: { source: 'softbox', side: 55, height: 40, stops: 3.5, backdrop: 'dark' },
  side: { source: 'lamp', hard: true, side: 90, height: 15, stops: 4, backdrop: 'dark' },
  rim: { source: 'softbox', side: -30, height: 20, stops: 2, back: 'both', backdrop: 'dark' },
  flash: { source: 'flash', hard: true, even: true, side: 0, height: 10, stops: 0.5 },
} satisfies Record<string, Partial<LightReading>>

type PresetId = keyof typeof READINGS
export const LIGHT_PRESETS = Object.keys(READINGS) as PresetId[]

function presetName(id: PresetId): string {
  switch (id) {
    case 'window': return t('柔和窗光')
    case 'bright': return t('明亮房间光')
    case 'sun': return t('逆光阳光')
    case 'even': return t('商品平光')
    case 'beauty': return t('美妆蝴蝶光')
    case 'rembrandt': return t('伦勃朗光')
    case 'side': return t('戏剧侧光')
    case 'rim': return t('双侧轮廓光')
    case 'flash': return t('直射闪光')
  }
}

/** What it looks like, in a few words. */
function presetEffect(id: PresetId): string {
  switch (id) {
    case 'window': return t('自然柔和，脸的一侧有淡淡的阴影')
    case 'bright': return t('到处明亮，阴影很浅，颜色干净')
    case 'sun': return t('头发发亮，画面温暖明亮')
    case 'even': return t('几乎没有阴影，衣服颜色最准确')
    case 'beauty': return t('皮肤平滑，鼻下与下巴有小片阴影')
    case 'rembrandt': return t('房间昏暗，脸的一侧沉入阴影')
    case 'side': return t('一半亮一半黑，对比最强')
    case 'rim': return t('头发与肩膀有亮边，正面偏暗')
    case 'flash': return t('像随手拍的快照，身后有清晰的影子')
  }
}

export interface LightPreset extends LightSetup {
  reading: LightReading
  effect: string
}

const FOLDER = '/img/light/'
/** The photo a light was read from. A ready-made one has none to show: its picture only serves to measure brightness and colors. */
export const ownPhoto = ({ url }: Pick<LightSetup, 'url'>) => (url.startsWith(FOLDER) ? undefined : url)

const FULL = Object.fromEntries(LIGHT_PRESETS.map((id) => [id, { ...DEFAULT_LIGHT, ...READINGS[id] }])) as Record<PresetId, LightReading>

export const lightPresets = (): LightPreset[] =>
  LIGHT_PRESETS.map((id) => ({ id: `preset-${id}`, name: presetName(id), effect: presetEffect(id), url: `${FOLDER}${id}.webp`, reading: FULL[id] }))
