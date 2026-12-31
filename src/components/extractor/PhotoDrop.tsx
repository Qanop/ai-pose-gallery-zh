import { ImagePlusIcon, LoaderCircleIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { type ReadPhotos, readPhotos } from './readPhotos'

interface Props extends ReadPhotos {
  label: string
  disabled?: boolean
  /** Only the icon, as a square. */
  small?: boolean
  /** The first step on an empty stage. */
  button?: boolean
}

export function PhotoDrop({ label, disabled, small, button, ...read }: Props) {
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement | null>(null)
  const add = async (files: File[]) => { setReading(true); await readPhotos(files, read); setReading(false) }
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" aria-label={label} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; void add(files) }} />
      <button
        type="button"
        disabled={disabled || reading}
        onClick={() => input.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); void add([...event.dataTransfer.files]) }}
        aria-label={small ? label : undefined}
        title={small ? label : undefined}
        className={cn('flex items-center justify-center gap-2 rounded-xl text-sm transition outline-none focus-visible:ring-3 focus-visible:ring-ring',
          button ? 'min-h-12 bg-primary px-5 text-[0.9375rem] font-semibold text-primary-foreground hover:bg-primary/85' : 'border border-dashed border-border bg-background text-muted-foreground hover:border-primary hover:text-foreground',
          small ? 'size-14 shrink-0' : !button && 'min-h-20 px-4')}
      >
        {reading ? <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <ImagePlusIcon className="size-4" />}
        {!small && label}
      </button>
    </>
  )
}
