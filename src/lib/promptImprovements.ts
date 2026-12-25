// One-click additions that fix what usually goes wrong. Each one is a plain line, so it can be edited or removed again.

export type PromptKind = 'shot' | 'pose' | 'outfit' | 'scene' | 'angle'

export interface Improvement {
  /** Source string for the button. */
  label: string
  /** FLUX.2 follows English better; the other services get the language of their template. */
  flux: string
  default: string
}

export const IMPROVEMENTS: Record<PromptKind, Improvement[]> = {
  shot: [
    { label: '手脚正确', flux: 'Correct anatomy: one head, two arms, two hands, two legs and two feet, each limb attached to the body once.', default: '• 人体结构正确：一个头、两条手臂、两只手、两条腿、两只脚，每个肢体只出现一次并与身体自然相连。' },
    { label: '更贴合姿势', flux: 'The outline of the body matches the pose image: head, elbows, hands, knees and feet are in the same places.', default: '• 身体轮廓与姿势参考图重合：头、手肘、双手、膝盖与双脚的位置完全一致。' },
    { label: '双手自然', flux: 'Natural relaxed hands with five fingers each.', default: '• 双手自然放松，每只手五根手指。' },
    { label: '脸部一致', flux: 'The face is clearly the same person as in the portrait, same eyes, nose, lips and face shape.', default: '• 脸部必须是人像参考图中的同一个人，眼睛、鼻子、嘴唇与脸型一致。' },
    { label: '服装完整', flux: 'Nothing of the outfit is missing, added or changed in color.', default: '• 服装不缺少、不增加、不改变颜色。' },
    { label: '全身入镜', flux: 'The whole body is visible from head to shoes, with space around it.', default: '• 从头到鞋全身入镜，四周留有空间。' },
    { label: '皮肤真实', flux: 'Natural skin with visible pores and fine texture, no smoothing.', default: '• 皮肤自然，可见毛孔与细节，不要磨皮。' },
  ],
  pose: [
    { label: '手脚正确', flux: 'Correct anatomy: one head, two arms, two hands, two legs and two feet, each limb attached to the body once.', default: '• 人体结构正确：一个头、两条手臂、两只手、两条腿、两只脚，每个肢体只出现一次。' },
    { label: '去掉服装与头发', flux: 'Remove every trace of hair, clothes, straps, seams, shoes and jewelry.', default: '• 彻底去掉头发、衣服、肩带、缝线、鞋子与首饰。' },
    { label: '线条更干净', flux: 'Few clean black lines of even width, no sketch lines.', default: '• 线条少而干净，粗细均匀，没有草稿线。' },
    { label: '保持取景', flux: 'The mannequin has the same size and position in the frame as the person in the photo.', default: '• 人体模型在画面中的大小与位置与照片中的人物一致。' },
  ],
  angle: [
    { label: '手脚正确', flux: 'Correct anatomy: one head, two arms, two hands, two legs and two feet, each limb attached to the body once.', default: '• 人体结构正确：一个头、两条手臂、两只手、两条腿、两只脚，每个肢体只出现一次。' },
    { label: '去掉服装与头发', flux: 'Remove every trace of hair, clothes, straps, seams, shoes and jewelry.', default: '• 彻底去掉头发、衣服、肩带、缝线、鞋子与首饰。' },
    { label: '双手位置不变', flux: 'Each hand touches the same part of the body as in the photo.', default: '• 每只手接触的身体部位与照片一致。' },
    { label: '转得更明显', flux: 'The change of the camera is clearly visible, the outline of the body is very different from the photo.', default: '• 镜头角度的变化要明显，身体轮廓与照片明显不同。' },
  ],
  scene: [
    { label: '去掉所有杂物', flux: 'Remove bags, bottles, boxes, cables and other loose things lying around.', default: '• 移除包、瓶子、箱子、线缆等散落的杂物。' },
    { label: '地面留空', flux: 'The middle of the ground is free, with enough open space for one person.', default: '• 画面中央的地面留空，足够一个人站立或坐下。' },
    { label: '光线一致', flux: 'Exactly the same light direction, brightness and color temperature as in the photo.', default: '• 光线方向、亮度与色温与照片完全一致。' },
    { label: '细节清晰', flux: 'Everything is sharp and detailed, with realistic materials.', default: '• 画面清晰，材质细节真实。' },
  ],
  outfit: [
    { label: '含鞋子与配饰', flux: 'Include the shoes and every accessory that is visible in the picture.', default: '• 包含鞋子与图中可见的全部配饰。' },
    { label: '不要道具', flux: 'No weapons, props, animals or furniture.', default: '• 不要武器、道具、动物或家具。' },
    { label: '颜色一致', flux: 'Exactly the same colors and patterns as in the picture.', default: '• 颜色与花纹与原图完全一致。' },
    { label: '补全被遮挡处', flux: 'Complete the parts that are hidden or cut off in the picture, in the same design.', default: '• 按同样的设计补全原图中被遮挡或裁切的部分。' },
    { label: '面料真实', flux: 'Real fabric: visible weave, seams, folds and weight.', default: '• 真实面料：可见织纹、缝线、褶皱与垂感。' },
  ],
}
