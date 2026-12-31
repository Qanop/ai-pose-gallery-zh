// What the body does in the library poses, for image models that read English. The names of the library are too short:
// "Bridge" or "Girl sitting" becomes a standing person with extra arms, because the outfit picture shows upright clothes.
// Poses that are not listed use their name.

const STANDARD: Record<string, string> = {
  P001: 'sitting on the floor, leaning back on one straight arm, one knee up with the other hand on it, the other leg stretched forward',
  P002: 'sitting on the floor, leaning on one straight arm, the other hand on the thigh, both legs together and stretched out diagonally',
  P003: 'sitting on the floor, leaning back on both straight arms, both legs together and stretched out',
  P004: 'sitting on the floor, leaning back on both hands, both knees up and together, both feet on the floor',
  P005: 'sitting on the floor, one knee up with a forearm resting on it, the other hand in the hair, the other leg bent in front',
  P006: 'sitting on the floor, leaning on one straight arm, the other hand on the hip, both legs together and stretched out diagonally',
  P007: 'reclining on the floor, leaning back on both arms, both legs together and stretched out',
  P008: 'sitting on the floor, both knees up and together, both hands behind the head, elbows out',
  P009: 'sitting on the floor, leaning on one arm, the other hand on the hip, both legs together and stretched out to the side',
  P010: 'sitting on the floor, leaning on one straight arm, the other hand on the lower leg, both legs stretched out',
  P011: 'sitting on the floor, both hands behind the head, elbows out, both legs together and stretched out',
  P012: 'sitting on the floor, both knees up, one elbow on a knee with the head resting on that hand, the other hand on the floor',
  P013: 'sitting on the floor with the hips on the ground, leaning back on both hands, both straight legs together and raised high in the air',
  P014: 'sitting on the floor, leaning back on one straight arm, one knee up with the other hand holding that ankle, the other leg stretched forward',
  P024: 'balancing on one straight leg, the other knee bent and that lower leg lifted up behind, one hand at the back of the head, the other arm hanging down',
  P031: 'kneeling upright on both knees, both hands on the thighs',
  P032: 'kneeling upright on both knees, both hands behind the head, elbows out',
  P033: 'kneeling on one knee, the other foot flat on the floor, forearms resting on the raised knee',
  P034: 'kneeling upright on both knees, the upper body leaning back, head tilted back, arms hanging down',
  P035: 'kneeling upright on both knees, both arms stretched straight up',
  // Without the word "hands": the drawing shows them, and named as well they became three.
  P036: 'kneeling upright on both knees, one hand in the hair, the other hand on the hip',
  P037: 'kneeling on one knee, the other foot flat on the floor, one hand at the chin, the other hand on the thigh, head tilted up',
  P038: 'kneeling on both knees, leaning far to one side with that hand on the floor, the other arm stretched up',
  P039: 'kneeling upright on both knees, both hands on the hips, the back arched',
  P040: 'kneeling upright on both knees, the hips pushed to one side, one hand behind the head, the other hand on the thigh',
  P041: 'sitting back on the heels on the floor, both hands on the thighs',
  P042: 'sitting on the floor between the folded lower legs, leaning forward with both hands on the floor in front',
  P043: 'sitting back on the heels on the floor, both hands behind the head, elbows out',
  P044: 'sitting on the floor between the folded lower legs, leaning back on both hands',
  P045: 'sitting on the floor with both bent legs folded to one side, leaning on one hand',
  P046: 'sitting on the floor with both bent legs folded to one side, leaning on one hand, the other hand at the cheek',
  P047: 'sitting on the floor with both bent legs folded to one side, leaning on one hand, the other arm stretched up',
  P048: 'sitting on the floor between the folded lower legs, one hand at the neck, the other hand on the thigh',
  P049: 'lying flat on the back on the floor, both arms on the floor above the head, both legs together and straight',
  P050: 'lying on one side on the floor, both legs together and stretched out, the head propped on one hand, the other hand on the hip',
  P051: 'lying on the belly on the floor, the upper body propped on both forearms, both lower legs bent up with the feet in the air',
  P052: 'lying on the back on the floor, one knee up with the foot on the floor, the other leg straight, one arm stretched out above the head',
  P054: 'lying on one side on the floor, both legs together, the head resting on one stretched arm, the other hand on the hip',
  P056: 'lying flat on the back on the floor, both straight legs together and raised vertically, both arms on the floor above the head',
  P057: 'lying on one side on the floor, both legs together and stretched out, the head resting on one arm stretched above it',
  P058: 'lying flat on the belly on the floor, the head resting on both folded arms, both legs straight',
  P059: 'lying on the back on the floor, the chest arched up, both arms on the floor above the head, both knees up',
  P061: 'squatting low with both feet on the floor, both hands on the knees',
  P062: 'squatting low, one hand on the floor beside the feet, the other hand on the knee',
  P063: 'squatting low, one elbow on the knee with the cheek resting on that hand',
  P064: 'squatting low, one hand in the hair, the other hand on the knee',
  P065: 'squatting on the toes, leaning forward with both hands on the floor in front',
  P066: 'squatting low, one hand on the floor, the other hand on the knee, the head turned over the shoulder',
  P067: 'standing with bent knees, bent forward at the hips, both hands on the knees',
  P068: 'standing with straight legs, the upper body folded down at the hips, both hands reaching to the shins',
  P069: 'standing, bent forward at the hips, one hand on the hip, the other hand on the thigh, the face turned up',
  P070: 'standing, bent forward at the hips with the hips pushed back, both hands on the thighs',
  P071: 'standing with straight legs, the upper body folded down at the hips, both arms hanging loose',
  P072: 'balancing on one straight leg, the upper body bent forward, the other leg stretched out behind at hip height, both arms reaching down',
  P073: 'standing upright, the upper body arched back, one hand on the hip',
  P074: 'kneeling on both knees, leaning back on both hands behind the body, the back arched',
  P075: 'standing, the upper body arched back, both arms raised in a V',
  P077: 'standing, the upper body turned to one side, both arms spread out at shoulder height',
  P078: 'kneeling on both knees, the upper body and head turned back over the shoulder, one hand on the floor',
  P079: 'sitting on the floor, leaning on one straight arm, the upper body turned, both legs together and stretched out',
}

const SECOND: Record<string, string> = {
  P001: 'standing with the weight on one leg, one hand on the head, the other hand on the hip',
  P003: 'standing, the body turned away, the head looking back over the shoulder, one hand on the hip',
  P004: 'standing with bent knees, the upper body leaning forward, both hands on the knees',
  P005: 'standing on one leg, the other knee pulled up to the chest with both arms around it',
  P007: 'standing with the feet apart, the body turned away, the head looking back over the shoulder',
  P009: 'standing, both hands in the hair, elbows out',
  P010: 'standing with the legs close together, both arms straight down in front of the body, the hands held together in front of the thighs',
  P016: 'sitting on the floor with both bent legs folded to one side, leaning on one straight arm, the other hand on the leg',
  P017: 'kneeling on the floor with both knees apart and resting on the floor, sitting back between the heels, the lower legs folded back with the feet beside the hips, both hands on the thighs',
  P021: 'sitting on the floor, one straight leg raised vertically with one hand holding that ankle, the other leg folded in front, the other hand on the floor behind',
  P023: 'reclining on the floor, leaning back on one arm, both legs stretched out',
  P025: 'sitting on the floor, one knee up with both arms around it, the other leg stretched out',
  P026: 'sitting on the floor with both bent legs folded to one side, both hands behind the head',
  P028: 'sitting on the floor, leaning back on both hands, one knee up, the other leg stretched forward',
  P030: 'sitting on the floor, both knees up in front of the chest, both hands at the ankles',
  P031: 'kneeling upright on both knees, both hands behind the head, the back arched',
  P032: 'on both hands and both knees on the floor, the back straight, the head looking forward',
  P035: 'kneeling on one knee, the other foot flat on the floor, one hand on the thigh, the other hand on the hip',
  P036: 'kneeling on the floor with both knees wide apart, the upper body leaning forward, propped on two straight arms, the lower legs folded back, both feet in their shoes sticking out behind the hips to the left and right',
  P038: 'the camel pose of yoga: kneeling on both knees, the back arched far back, both hands holding the heels, the head hanging back',
  P039: 'kneeling upright on both knees, the upper body turned, one hand on the head, the other hand on the hip',
  P040: 'the extended puppy pose of yoga: kneeling on both knees, the chest lowered to the floor, both arms stretched forward on the floor',
  P041: 'on both hands and one knee on the floor, the other straight leg raised high behind',
  P042: 'kneeling on the floor with both knees apart, sitting back on the heels, leaning forward on both straight arms, both hands flat on the floor between the knees',
  P043: 'kneeling on both knees with the knees apart, the upper body leaning back, the head tilted to one side, both arms hanging straight down beside the body',
  P044: 'kneeling on both knees, leaning to one side with one hand on the floor, the other arm arched over the head',
  P045: 'kneeling on both knees, leaning back with one hand on the heel, the other hand on the head',
  P046: 'lying on one side on the floor, the head propped on one hand, one knee up with the foot on the floor',
  P047: 'lying on the belly on the floor, the chin resting on both hands, both lower legs bent up with the feet in the air',
  P048: 'the cobra pose of yoga: lying on the belly, both straight arms pushing the upper body up, both legs flat on the floor',
  P049: 'lying on the back on the floor, both arms on the floor above the head, one foot on the floor, the other straight leg raised high',
  P050: 'lying on the back on the floor, both knees together and tipped to one side, both arms on the floor above the head',
  P051: 'lying on the belly on the floor, the upper body propped on both forearms, both legs flat and straight',
  P052: 'lying on one side on the floor, both legs stretched out, both arms above the head',
  P054: 'the extended puppy pose of yoga: kneeling on both knees, the hips above the knees, the chest and the head low near the floor, both arms stretched forward with the hands flat on the floor',
  P055: 'lying on the back on the floor, both straight legs raised in the air in a V as in a pilates stretch, both hands at the backs of the thighs',
  P056: 'lying on the back on the floor, both arms on the floor above the head, one knee up, the other leg straight',
  P057: 'lying on the belly on the floor, propped on both forearms, one knee bent out to the side',
  P059: 'lying on the back on the floor, both knees up with the feet on the floor, one arm behind the head',
  P061: 'lying on one side on the floor, both legs stretched out, one hand behind the head',
  P062: 'lying on the back on the floor, both knees pulled up to the chest, both arms around the legs',
  P063: 'lying on the belly on the floor, propped on both forearms, the chin on one hand, one lower leg bent up with the foot in the air',
  P065: 'sitting on the floor, leaning back on both arms, one knee up, the other leg stretched forward',
  P066: 'the shoulder bridge of yoga: lying on the back with the shoulders and both arms on the floor, both feet on the floor, the hips lifted high',
  P067: 'rolled onto the shoulders on the floor, the hips above the chest, both legs together and pointing up, both hands on the thighs',
  P068: 'the plough pose of yoga: lying on the shoulders, the hips high, both straight legs folded over the head with the toes on the floor',
  P069: 'the plough pose of yoga: lying on the shoulders, the hips high, both knees folded down to the floor beside the head',
  P070: 'squatting low with both feet flat on the floor, both forearms on the knees',
  P071: 'squatting on the toes, leaning forward with both hands on the floor between the feet',
  P072: 'a gymnastic bridge, a full backbend: the belly faces up, both hands and both feet stand on the floor, the hips are the highest point, the head hangs upside down between the arms',
  P073: 'a standing split: standing on one straight leg, the upper body folded all the way down with both hands on the floor and the head hanging down, the other leg stretched straight up',
  P074: 'a front split: both legs stretched out flat on the floor in opposite directions, the hips touch the floor, the upper body arched back, both arms reaching up and back',
  P075: 'a side split: sitting upright on the floor, both legs stretched out flat to opposite sides, both hands on the floor in front',
  P076: 'a shoulder stand: the back of the head, shoulders and elbows on the floor, both hands support the back, the body and both legs point straight up, the feet apart',
  P077: 'kneeling on the floor with both knees down on the floor in front, sitting back on the heels, both lower legs folded flat under the body, leaning back with both hands on the floor behind, the chest lifted',
  P079: 'a shoulder bridge on one leg: the shoulders and both arms on the floor, one foot on the floor, the hips lifted, the other leg pointing straight up',
  P080: 'the reverse tabletop of yoga: both hands and both feet on the floor, the belly faces up, the body flat like a table, the knees bent',
}

// Half-length drawings whose name says nothing about the legs or the place: the model adds a leg, a second table or a wall.
const HALF: Record<string, string> = {
  P030: 'standing upright on both feet, both arms folded in front of the body, one hand at the other elbow',
  P032: 'sitting on a chair at a plain table, leaning forward, both forearms lying folded on the table top',
  P049: 'the tabletop pose of yoga: on both hands and both knees on the floor, the hips up above the knees, the back flat, both arms straight, the face to the front',
  P067: 'lying on the belly on the floor, the chest lifted, both straight arms stretched forward with the hands on the floor, both legs together, straight and flat on the floor behind',
}

/** Undefined for poses that are not listed. */
export function bodyWords(id: string): string | undefined {
  const half = /^upper80v2_(P\d+)_/.exec(id)?.[1]
  if (half) return HALF[half]
  const [, system, number] = /^full_(single|sexy)_(P\d+)_/.exec(id) ?? []
  return system && (system === 'single' ? STANDARD : SECOND)[number]
}

/** The person's table and chair are cut out with the person, in the shape of the body, so the place gets only pieces of them. */
export const sitsAtTable = (id: string) => /\bat a plain table\b/.test(bodyWords(id) ?? '')

// The 3D model gives a half-length drawing legs that stand. These have a full-length drawing of the same position.
const FULL_LENGTH: Record<string, string> = { upper80v2_P049: 'full_sexy_P032' }
/** The picture to read the body from. */
export const bodyPicture = (path: string) => path.replace(/upper80v2_P\d+/, (half) => FULL_LENGTH[half] ?? half)

// Most drawings of a lying or bent body have the head on the left, so without words the model also puts it there.
const HEAD_RIGHT = /^full_(?:single_P050_(?:front|high|low|diag)|sexy_(?:P028_side|P041_front|P052_(?:front|diag)|P053_|P065_side|P069_))/
const HEAD_LEFT = new RegExp(`^full_(?:single_(?:${[
  'P00[1-7]_side', 'P007_diag', 'P009_side', 'P013_(?:low|side|diag)', 'P014_side', 'P049_(?:side|diag)', 'P050_side', 'P051_side', 'P052_side',
  'P054_', 'P056_side', 'P057_(?:front|low|side|diag)', 'P058_side', 'P059_(?:side|diag)', 'P072_side', 'P079_side',
].join('|')})|sexy_(?:${[
  'P020_diag', 'P022_side', 'P023_side', 'P025_side', 'P040_side', 'P046_', 'P047_side', 'P048_diag', 'P049_', 'P050_', 'P051_', 'P054_(?:side|diag)', 'P056_', 'P057_',
  'P058_', 'P059_', 'P060_(?:side|diag)', 'P063_(?:front|side|diag)', 'P064_', 'P066_', 'P072_', 'P062_front', 'P079_(?:front|low)', 'P080_side',
].join('|')}))`)

/** A sentence without its full stop, to go into the pose slot. */
export function headSide(id: string): string {
  if (HEAD_RIGHT.test(id)) return 'The head is on the right side of the picture, the feet are on the left side'
  return HEAD_LEFT.test(id) ? 'The head is on the left side of the picture, the feet are on the right side' : ''
}

/** These drawings are called front views, but show the body from the side; with the wrong word the person turns to the camera. */
const FRONT_IS_SIDE = /^full_sexy_P0(?:38|40|41|49|51|54|62|67|68|69|72|73|74|77|79)_front$/
export const seenFromSide = (id: string) => FRONT_IS_SIDE.test(id)
