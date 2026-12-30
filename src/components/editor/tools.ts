import { BoxIcon, BrushIcon, CropIcon, Globe2Icon, ImageUpscaleIcon, LampIcon, type LucideIcon, PersonStandingIcon, SlidersHorizontalIcon, SparklesIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Tool } from '@/store/editorStore'
import { AdjustTool } from './AdjustTool'
import { AngleTool } from './AngleTool'
import { EffectsTool } from './EffectsTool'
import { FixTool } from './FixTool'
import { FrameTool } from './FrameTool'
import { LightTool } from './LightTool'
import { ObjectTool } from './ObjectTool'
import { PlaceTool } from './PlaceTool'
import { PoseTool } from './PoseTool'
import type { ToolProps } from './tool'

export const TOOLS: readonly { id: Tool; label: string; note: string; icon: LucideIcon; view: ComponentType<ToolProps> }[] = [
  { id: 'place', label: '背景', note: '换成另一个地方，或让原来的地方更美', icon: ImageUpscaleIcon, view: PlaceTool },
  { id: 'fix', label: '修正', note: '涂抹一处：移除、更改、修复或还原', icon: BrushIcon, view: FixTool },
  { id: 'light', label: '光线', note: '主光、轮廓光与色片，像在影棚里', icon: LampIcon, view: LightTool },
  { id: 'effects', label: '特效', note: '飘雪、光环、花瓣，或由模型绘制翅膀与火焰', icon: SparklesIcon, view: EffectsTool },
  { id: 'object', label: '物体', note: '加入道具、家具或植物', icon: BoxIcon, view: ObjectTool },
  { id: 'adjust', label: '调整', note: '整张、人物、背景或涂抹处的亮度与颜色', icon: SlidersHorizontalIcon, view: AdjustTool },
  { id: 'pose', label: '姿势', note: '小幅修正头、手臂或身体', icon: PersonStandingIcon, view: PoseTool },
  { id: 'angle', label: '机位', note: '拖动地球仪改变拍摄角度，用滑块更换镜头', icon: Globe2Icon, view: AngleTool },
  { id: 'frame', label: '画面', note: '裁剪，或让照片向外延伸', icon: CropIcon, view: FrameTool },
]
