import { ImagePlusIcon, LoaderCircleIcon } from 'lucide-react'
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react'
import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { photoAspect, type SourcePhoto } from '@/lib/photoshoot'
import { photoName } from '@/lib/poseDescription'
import { cn } from '@/lib/utils'
import { fileToDataUrl, loadImage } from '@/services/aiShared'

interface Props {
  label: string
  /** Name of a picture whose file name says nothing. */
  fallbackName: string
  disabled?: boolean
  /** Keeps a photo that will be downloaded again larger than a reference picture. */
  large?: boolean
  /** Only the icon, as a square. */
  small?: boolean
  onAdd: (photo: SourcePhoto) => Promise<void>
}

export function PhotoDrop({ label, fallbackName, disabled, large, small, onAdd }: Props) {
  const [reading, setReading] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const addFiles = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (!images.length) return
    setReading(true)
    try {
      for (const file of images) {
        const url = await (large ? fileToDataUrl(file, 3072, 'image/jpeg') : fileToDataUrl(file))
        const { width, height } = await loadImage(url)
        await onAdd({ id: crypto.randomUUID(), name: photoName(file.name) || fallbackName, url, aspect: photoAspect(width, height), proposals: [] })
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('图片读取失败'))
    } finally {
      setReading(false)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label={label}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(e.target.files || [])
          e.target.value = ''
          void addFiles(files)
        }}
      />
      <button
        type="button"
        disabled={disabled || reading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e: DragEvent<HTMLButtonElement>) => {
          e.preventDefault()
          void addFiles(Array.from(e.dataTransfer.files))
        }}
        aria-label={small ? label : undefined}
        title={small ? label : undefined}
        className={cn('flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background text-sm text-muted-foreground transition hover:border-primary hover:text-foreground', small ? 'size-14 shrink-0' : 'min-h-20 px-4')}
      >
        {reading ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <ImagePlusIcon className="size-4" />}
        {!small && label}
      </button>
    </>
  )
}
