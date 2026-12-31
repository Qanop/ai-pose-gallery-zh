// The settings of a light as a list, without saying which lamp to use: every studio and every home has other ones.
import { t } from '@/i18n'
import { fillBelow, fillSide, lightScene, mainDistance, mainHeight, noFill, onCamera, rimSides, rise } from '@/lib/lightScene'
import { isAiry, isBounced, type LightReading, mainSide } from '@/lib/lightSetup'

export interface PlanRow {
  id: 'main' | 'fill' | 'rim' | 'background' | 'camera'
  name: string
  where: string
  height: string
  distance: string
  /** Hard or soft, and what makes it so. */
  kind: string
  /** Compared with the main light. */
  power: string
}

const five = (deg: number) => Math.round(Math.abs(deg) / 5) * 5

function where(deg: number): string {
  const turn = five(deg)
  if (turn < 15) return t('镜头方向（0°）')
  if (turn > 165) return t('人物正后方（180°）')
  const params = { deg: turn }
  if (turn > 100) return deg > 0 ? t('人物身后右侧，{deg}°', params) : t('人物身后左侧，{deg}°', params)
  return deg > 0 ? t('画面右侧，{deg}°', params) : t('画面左侧，{deg}°', params)
}

function level(deg: number, meters: number): string {
  const cm = Math.round(Math.abs(rise(deg, meters)) * 100)
  if (!cm) return t('与眼睛同高')
  return deg > 0 ? t('比眼睛高约 {cm} 厘米，向下倾斜', { cm }) : t('比眼睛低约 {cm} 厘米，向上照', { cm })
}

const meters = (value: number) => t('约 {m} 米', { m: value })

/** One stop is half the light. */
export function powerText(stops: number): string {
  const rounded = Math.round(stops * 2) / 2
  if (!rounded) return t('与主光相同')
  const n = Math.abs(rounded)
  return rounded > 0 ? t('比主光亮 {n} 档', { n }) : t('比主光暗 {n} 档（约 1/{part}）', { n, part: Math.round(2 ** n) })
}

export function lightPlan(light: LightReading): PlanRow[] {
  const { hard, stops, back, backdrop, even } = light
  const bounced = isBounced(light)
  const flash = onCamera(light)
  const side = mainSide(light)
  const far = mainDistance(light)
  const rows: PlanRow[] = [{
    id: 'main', name: t('主光'),
    where: even && !flash ? t('镜头上方一盏，或左右 45° 各一盏同样亮的灯') : where(side),
    height: level(mainHeight(light), far),
    distance: flash ? t('在相机上或紧贴相机') : meters(far),
    kind: flash ? t('直射闪光灯或环形灯，不加柔光') : hard ? t('硬光：小而裸的光源，如标准罩、蜂巢罩、直射阳光') : t('柔光：大光源，直径 90 厘米以上，如柔光箱、柔光布、雷达罩加柔光布'),
    power: t('基准，先设定这一盏'),
  }]
  if (bounced) {
    rows.push({
      id: 'fill', name: t('补光'), where: where(fillSide(light)), height: t('在胸口以下，朝上对着脸'), distance: meters(1),
      kind: t('反光板：白色柔和，银色更亮更硬'), power: powerText(-Math.max(1, stops)),
    })
  } else if (!even) {
    const none = noFill(light), below = fillBelow(light)
    rows.push({
      id: 'fill', name: none ? t('不补光') : t('补光'), where: below ? t('脸的下方，胸口位置') : where(fillSide(light)),
      height: below ? t('水平放置，朝上') : t('与脸同高'), distance: none || below ? meters(0.5) : meters(1.5),
      kind: none ? t('黑布或黑板，吸收墙面的反射') : isAiry(light) ? t('反光板，再加一盏在镜头后方打向白色天花板或白墙的强灯') : t('反光板，或一盏较弱的柔光灯'), power: none ? t('关闭') : powerText(-stops),
    })
  }
  const rims = rimSides(light)
  if (rims.length) {
    rows.push({
      id: 'rim', name: back === 'both' ? t('轮廓光（两盏）') : t('轮廓光'),
      where: back === 'both' ? t('人物身后左右各一盏，约 145°') : where(rims[0]),
      height: t('略高于头顶，不要照进镜头'), distance: meters(1.5), kind: t('硬光：窄光源，加蜂巢罩'), power: powerText(1),
    })
  }
  rows.push({
    id: 'background', name: t('背景'), where: t('人物身后的墙'), height: '-',
    distance: backdrop === 'dark' || lightScene(light, 'lamp').wall >= 1.8 ? t('人物离墙 2 米以上') : backdrop === 'bright' ? t('人物离墙约 1.5 米') : t('人物离墙约 1-1.5 米'),
    kind: backdrop === 'dark' ? t('不打光；主光加蜂巢罩，避免照到墙') : backdrop === 'bright' ? (bounced ? t('明亮的窗户，或一盏均匀照亮墙面的灯') : t('一盏均匀照亮墙面的灯')) : t('由主光顺带照亮'),
    power: backdrop === 'dark' ? powerText(-3) : backdrop === 'bright' ? powerText(1) : powerText(-1),
  })
  rows.push({
    id: 'camera', name: t('相机'), where: t('人物正前方（0°）'), height: t('半身：与眼睛同高；全身：与腰同高'), distance: t('半身约 2 米，全身约 4 米'),
    kind: t('全画幅 50-85 毫米'), power: '-',
  })
  return rows
}
