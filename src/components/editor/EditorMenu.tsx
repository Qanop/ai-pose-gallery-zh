import { ContrastIcon, CopyIcon, CopyPlusIcon, FileImageIcon, FolderDownIcon, KeyboardIcon, MoreHorizontalIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { t } from '@/i18n'
import type { EditPhoto, EditStep } from '@/lib/editSteps'
import { copyStep, downloadAll, downloadStep, patchEditor, stepAsPhoto } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'
import { COMMAND, isTyping } from './keys'

const KEYS: readonly { label: string; keys: string[] }[] = [
  { label: '切换工具', keys: ['1', '-', '9', 'M'] },
  { label: '撤销，重做', keys: [`${COMMAND}Z`, `${COMMAND}⇧Z`] },
  { label: '应用当前工具', keys: [`${COMMAND}↵`] },
  { label: '按住显示原照片', keys: ['\\'] },
  { label: '前后对比', keys: ['C'] },
  { label: '画笔大小', keys: ['[', ']'] },
  { label: '画笔或橡皮', keys: ['X'] },
  { label: '画直线', keys: ['⇧'] },
  { label: '按住空格移动照片', keys: ['␣'] },
  { label: '适应窗口', keys: ['0'] },
  { label: '全屏', keys: ['F'] },
  { label: '粘贴照片', keys: [`${COMMAND}V`] },
  { label: '复制图片', keys: [`${COMMAND}C`] },
  { label: '下载', keys: [`${COMMAND}S`] },
]

export function EditorMenu({ config, photos, photo, step, plain }: { config: ApiConfig; photos: EditPhoto[]; photo: EditPhoto; step: EditStep; plain: boolean }) {
  const [help, setHelp] = useState(false)
  useEffect(() => {
    const listen = (event: KeyboardEvent) => { if (event.key === '?' && !isTyping(event.target)) setHelp(true) }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-10" aria-label={t('更多')} title={t('更多')}><MoreHorizontalIcon /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="dark w-64 bg-popover text-popover-foreground [&_[data-slot=dropdown-menu-item]]:min-h-9">
          <DropdownMenuItem onSelect={() => void copyStep(step)}><CopyIcon />{t('复制图片')}<DropdownMenuShortcut>{COMMAND}C</DropdownMenuShortcut></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void downloadStep(photo, step, true)}><FileImageIcon />{t('下载 PNG')}</DropdownMenuItem>
          {photos.length > 1 && <DropdownMenuItem onSelect={() => void downloadAll(photos)}><FolderDownIcon />{t('下载全部 {n} 张照片', { n: photos.length })}</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => void stepAsPhoto(config, photo, step)}><CopyPlusIcon />{t('作为新照片继续')}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked={plain} onCheckedChange={(next) => void patchEditor({ plain: next })} className="pl-2"><ContrastIcon />{t('灰色背景，便于判断颜色')}</DropdownMenuCheckboxItem>
          <DropdownMenuItem onSelect={() => setHelp(true)}><KeyboardIcon />{t('键盘快捷键')}<DropdownMenuShortcut>?</DropdownMenuShortcut></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="dark max-h-[85dvh] overflow-y-auto bg-popover text-popover-foreground sm:max-w-lg">
          <DialogHeader><DialogTitle>{t('键盘快捷键')}</DialogTitle><DialogDescription>{t('滑块：双击恢复，点击数字可直接输入，按住 Shift 拖动更精细。')}</DialogDescription></DialogHeader>
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {KEYS.map(({ label, keys }) => <div key={label} className="flex min-h-10 items-center justify-between gap-3 text-sm"><dt>{t(label)}</dt><dd className="flex shrink-0 items-center gap-1">{keys.map((key) => (key === '-' ? <span key={key}>-</span> : <kbd key={key} className="min-w-7 rounded-md bg-white/12 px-1.5 py-1 text-center font-sans text-xs">{key}</kbd>))}</dd></div>)}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  )
}
