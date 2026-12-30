import type { LinkProps } from '@tanstack/react-router'
import {
  BookOpenIcon,
  CameraIcon,
  ImageIcon,
  ImageUpscaleIcon,
  IdCardIcon,
  KeyRoundIcon,
  LampIcon,
  LayoutDashboardIcon,
  PersonStandingIcon,
  PlugIcon,
  ScanLineIcon,
  ShirtIcon,
  SparklesIcon,
  UserRoundIcon,
  WandSparklesIcon,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  title: string
  to: NonNullable<LinkProps['to']>
  icon: LucideIcon
  badge?: string
  isNew?: boolean
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    label: '工作台',
    items: [
      { title: '图库总览', to: '/', icon: LayoutDashboardIcon },
      { title: 'AI 角色合成台', to: '/studio', icon: SparklesIcon, badge: 'PRO' },
      { title: '写真连拍', to: '/photoshoot', icon: CameraIcon, isNew: true },
      { title: '参考提取台', to: '/extractor', icon: ScanLineIcon, isNew: true },
      { title: '照片编辑台', to: '/editor', icon: ImageUpscaleIcon, isNew: true },
      { title: '布光解析', to: '/light', icon: LampIcon, isNew: true },
      { title: '角色卡创作台', to: '/character-studio', icon: WandSparklesIcon, isNew: true },
    ],
  },
  {
    label: '参考图库',
    items: [
      { title: '原创角色卡', to: '/characters', icon: IdCardIcon, badge: '1,000', isNew: true },
      { title: '动作姿势库', to: '/poses', icon: PersonStandingIcon, badge: '1,439' },
      { title: '服装穿搭库', to: '/costumes', icon: ShirtIcon, badge: '3,224' },
      { title: '人像颜值库', to: '/portraits', icon: UserRoundIcon, badge: '1,499' },
      { title: '背景库', to: '/backgrounds', icon: ImageIcon, isNew: true },
    ],
  },
  {
    label: '配置与说明',
    items: [
      { title: 'API 接口配置', to: '/settings', icon: KeyRoundIcon },
      { title: 'MCP 接入', to: '/mcp-guide', icon: PlugIcon, isNew: true },
      { title: '使用说明与免责声明', to: '/guide', icon: BookOpenIcon },
    ],
  },
]

const allItems = navGroups.flatMap((g) => g.items)

export function activeNavTo(pathname: string): string | undefined {
  let best: string | undefined
  for (const { to } of allItems) {
    const hit = to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
    if (hit && (!best || to.length > best.length)) best = to
  }
  return best
}
