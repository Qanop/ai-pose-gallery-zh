import { t } from '@/i18n'
import { lightPresets } from '@/lib/lightPresets'
import { lightPattern, type LightReading, type LightSetup, patternText } from '@/lib/lightSetup'
import type { SetLight } from '@/lib/photoshoot'

/** A light as it is offered for the burst. */
export interface LightOption {
  id: string
  name: string
  effect: string
  /** Missing after the setup was deleted. */
  url?: string
  /** Head and shoulders only. */
  face?: string
  reading: LightReading
  own: boolean
}

const ownEffect = (light: LightReading) => [patternText(lightPattern(light)).name, light.hard ? t('硬光') : t('柔光')].join(t('、'))

/** Ready-made lights, then those of own photos. A light stays usable in its group after it was deleted. */
export function lightOptions(setups: LightSetup[], chosen?: SetLight): LightOption[] {
  const list: LightOption[] = [
    ...lightPresets().map((preset) => ({ ...preset, own: false })),
    ...setups.flatMap(({ id, name, url, reading }) => (reading ? [{ id, name: name || t('布光'), effect: ownEffect(reading), url, reading, own: true }] : [])),
  ]
  return chosen && !list.some((light) => light.id === chosen.id) ? [...list, { ...chosen, name: chosen.name || t('布光'), effect: ownEffect(chosen.reading), own: true }] : list
}
