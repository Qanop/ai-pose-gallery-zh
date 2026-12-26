// Words for poses rebuilt from photos. The description ends up in the prompts, so it decides whether a
// seated photo stays seated once an outfit is added.

/** Source strings; shown and stored in the interface language. Only one of these can apply at a time. */
export const BODY_POSES = [
  '站立', '双脚交叉站立', '行走', '盘腿坐在地上', '侧坐在地上', '抱膝坐在地上', '坐在椅子上', '跪姿', '蹲姿', '前倾', '仰卧', '俯卧', '侧卧',
] as const

export const ARM_POSES = [
  '双手背在身后', '一只手放在脑后', '双手放在脑后', '一只手举起握拳', '双臂举起', '双手叉腰', '一只手叉腰', '双臂交叉在胸前', '双手放在腿上', '双手撑地', '双臂自然下垂',
] as const

export const descriptionParts = (description: string) => description.split(/[，,、]/).map((part) => part.trim()).filter(Boolean)

/** How automatic descriptions start. */
const SUPPORT = /^(?:standing|walking|sitting|seated|kneeling|squatting|crouching|lying|leaning|站|行走|坐|跪|蹲|躺|趴|仰卧|俯卧|侧卧)/i

/** Replace the body position, which always comes first. `bodies` are the choices in the interface language. */
export function setBodyPose(description: string, body: string, bodies: string[], separator: string): string {
  return [body, ...descriptionParts(description).filter((part, i) => !bodies.includes(part) && !(i === 0 && SUPPORT.test(part)))].join(separator)
}

/** Add an arm position, or remove it when it is already there. */
export function toggleArmPose(description: string, arm: string, separator: string): string {
  const parts = descriptionParts(description)
  return (parts.includes(arm) ? parts.filter((part) => part !== arm) : [...parts, arm]).join(separator)
}

/** The first two parts of the description, only one when they are long, or the fallback when nothing is described yet. */
export function poseTitle(description: string | undefined, fallback: string): string {
  const [first = '', second] = descriptionParts(description ?? '')
  const both = second ? `${first} · ${second}` : first
  return (both.length > 60 ? first : both).slice(0, 80) || fallback
}

/** File names like "IMG_2041" or "8a4cf015-image" say nothing about the pose. Returns '' for those. */
export function photoName(fileName: string): string {
  const words = fileName.replace(/\.[^.]+$/, '').split(/[\s_\-.()]+/).filter(Boolean)
  const meaningful = words.filter((word) => !/^(img|image|photo|picture|pic|dsc[nf]?|pxl|screenshot|screen|shot|download|unnamed|untitled|copy|chatgpt|at|am|pm|\d+|[\da-f]{6,})$/i.test(word))
  return meaningful.length ? words.join(' ') : ''
}
