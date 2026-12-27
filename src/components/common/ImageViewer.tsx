import { useRef, type ReactNode } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ZoomViewport, type ZoomViewportProps } from './ZoomViewport'
import { t } from '@/i18n'

interface ImageViewerProps extends ZoomViewportProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  subtitle?: string
  children?: ReactNode
  /** Extra buttons in the title bar. */
  actions?: ReactNode
  /** Small picture to compare with: a column beside the image, on phones in its corner. */
  side?: ReactNode
  /** Set these to move through several images with the arrow buttons or the arrow keys. */
  onPrevious?: () => void
  onNext?: () => void
}

export function ImageViewer({ open, onOpenChange, title, subtitle, actions, side, onPrevious, onNext, ...viewportProps }: ImageViewerProps) {
  title ??= t('图片大图预览')
  const returnFocus = useRef<HTMLElement | null>(null)
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/60" />
      <DialogPrimitive.Content aria-describedby={undefined}
        onOpenAutoFocus={() => { returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null }}
        onCloseAutoFocus={(event) => { if (returnFocus.current?.isConnected) { event.preventDefault(); returnFocus.current.focus() } }}
        onKeyDown={(event) => {
          // A zoomed image uses the arrow keys to pan and stops the event before it gets here.
          const move = event.key === 'ArrowLeft' ? onPrevious : event.key === 'ArrowRight' ? onNext : undefined
          if (move) { event.preventDefault(); move() }
        }}
        onEscapeKeyDown={(event) => { event.preventDefault(); event.stopPropagation(); onOpenChange(false) }}
        className="fixed top-1/2 left-1/2 z-[101] flex h-[92dvh] w-[96vw] max-w-6xl -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl bg-background p-3 text-foreground shadow-xl outline-none sm:p-4">
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {/* On small screens the buttons get a row of their own, below the title and the close button. */}
          <div className="order-last flex w-full flex-wrap gap-2 empty:hidden sm:order-none sm:w-auto">
            {actions}
            {viewportProps.imageUrl && !viewportProps.children && <Button asChild variant="outline" className="min-h-11"><a href={viewportProps.imageUrl} download="image.png"><DownloadIcon className="size-4" />{t('下载原图')}</a></Button>}
          </div>
          <DialogPrimitive.Close asChild><Button variant="ghost" className="min-h-11 min-w-11 self-start" aria-label={t('关闭图片预览')}><XIcon className="size-4" /></Button></DialogPrimitive.Close>
        </div>
        <div className="flex min-h-0 flex-1 gap-3">
          {side && <div className="hidden w-40 shrink-0 overflow-y-auto sm:block lg:w-56">{side}</div>}
          <div className="relative flex min-h-0 min-w-0 flex-1">
            <ZoomViewport {...viewportProps} className="min-h-0 flex-1" corner={side && <div className="w-16 sm:hidden">{side}</div>} />
            {onPrevious && <Button type="button" variant="secondary" size="icon" aria-label={t('上一张图片')} onClick={onPrevious} className="absolute top-1/2 left-2 size-11 -translate-y-1/2 rounded-full shadow-lg"><ChevronLeftIcon className="size-5" /></Button>}
            {onNext && <Button type="button" variant="secondary" size="icon" aria-label={t('下一张图片')} onClick={onNext} className="absolute top-1/2 right-2 size-11 -translate-y-1/2 rounded-full shadow-lg"><ChevronRightIcon className="size-5" /></Button>}
          </div>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}
