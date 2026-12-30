import { BoxIcon, BrushIcon, CropIcon, Globe2Icon, ImageUpscaleIcon, LampIcon, type LucideIcon, MoveIcon, PersonStandingIcon, SlidersHorizontalIcon, SparklesIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Tool } from '@/store/editorStore'
import { AdjustTool } from './AdjustTool'
import { AngleTool } from './AngleTool'
import { EffectsTool } from './EffectsTool'
import { FixTool } from './FixTool'
import { FrameTool } from './FrameTool'
import { LightTool } from './LightTool'
import { MoveTool } from './MoveTool'
import { ObjectTool } from './ObjectTool'
import { PlaceTool } from './PlaceTool'
import { PoseTool } from './PoseTool'
import type { ToolProps } from './tool'

export const TOOLS: readonly { id: Tool; label: string; note: string; icon: LucideIcon; /** On the keyboard. */ key: string; view: ComponentType<ToolProps> }[] = [
  { id: 'place', label: '背景', note: '换成另一个地方，或让原来的地方更美', icon: ImageUpscaleIcon, key: '1', view: PlaceTool },
  { id: 'fix', label: '修正', note: '涂抹一处：移除、更改、修复或还原', icon: BrushIcon, key: '2', view: FixTool },
  { id: 'light', label: '光线', note: '主光、轮廓光与色片，像在影棚里', icon: LampIcon, key: '3', view: LightTool },
  { id: 'effects', label: '特效', note: '飘雪、光环、花瓣，或由模型绘制翅膀与火焰', icon: SparklesIcon, key: '4', view: EffectsTool },
  { id: 'object', label: '物体', note: '加入道具、家具或植物', icon: BoxIcon, key: '5', view: ObjectTool },
  { id: 'move', label: '移动', note: '拿起人物或东西，放大、缩小、放远或放到后面', icon: MoveIcon, key: 'M', view: MoveTool },
  { id: 'adjust', label: '调整', note: '整张、人物、背景或涂抹处的亮度与颜色', icon: SlidersHorizontalIcon, key: '6', view: AdjustTool },
  { id: 'pose', label: '姿势', note: '小幅修正头、手臂或身体', icon: PersonStandingIcon, key: '7', view: PoseTool },
  { id: 'angle', label: '机位', note: '拖动地球仪改变拍摄角度，用滑块更换镜头', icon: Globe2Icon, key: '8', view: AngleTool },
  { id: 'frame', label: '画面', note: '裁剪，或让照片向外延伸', icon: CropIcon, key: '9', view: FrameTool },
]
