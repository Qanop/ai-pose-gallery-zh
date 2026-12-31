import { ImagePlusIcon } from 'lucide-react'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import '@/components/common/stage.css'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import { addFiles } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'
import { isTyping } from './keys'

const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files')

/** Photos can be dropped anywhere on the editor, or pasted. */
export function DropArea({ config, className, children }: { config: ApiConfig; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false)
  /** Entering a child leaves its parent, so both are counted. */
  const depth = useRef(0)
  const paste = useEffectEvent((event: ClipboardEvent) => {
    const files = [...(event.clipboardData?.files ?? [])]
    if (files.length && !isTyping(event.target)) { event.preventDefault(); void addFiles(config, files) }
  })
  useEffect(() => { const listen = (event: ClipboardEvent) => paste(event); window.addEventListener('paste', listen); return () => window.removeEventListener('paste', listen) }, [])
  return (
    <section aria-label={t('照片编辑台')} className={cn('photo-stage dark @container relative isolate min-w-0 overflow-clip bg-(--stage) text-foreground', className)}
      onDragEnter={(event) => { if (hasFiles(event)) { depth.current++; setOver(true) } }}
      onDragLeave={(event) => { if (hasFiles(event) && --depth.current <= 0) { depth.current = 0; setOver(false) } }}
      onDragOver={(event) => { if (hasFiles(event)) event.preventDefault() }}
      onDropCapture={() => { depth.current = 0; setOver(false) }}
      onDrop={(event) => { if (event.defaultPrevented || !hasFiles(event)) return; event.preventDefault(); void addFiles(config, [...event.dataTransfer.files]) }}>
      {children}
      {over && <div className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-black/70 text-lg font-medium"><ImagePlusIcon className="size-8 text-primary" />{t('松开即可加入照片')}</div>}
    </section>
  )
}
