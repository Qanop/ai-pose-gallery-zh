import { CheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  /** What a click chooses, for screen readers. */
  label: string
  name: string
  note?: string
  picked: boolean
  onPick: () => void
  onDoubleClick?: () => void
  image?: string
  /** Of the picture, such as `aspect-3/4`. */
  aspect: string
  fit?: 'cover' | 'contain'
  /** Lies on the picture and is no part of the button. */
  corner?: ReactNode
  /** Instead of a picture, or on top of it. */
  children?: ReactNode
}

/** A choice shown as a picture. The chosen one gets a colored frame, because a white one disappears on a bright photo. */
export function PickTile({ label, name, note, picked, onPick, onDoubleClick, image, aspect, fit = 'cover', corner, children }: Props) {
  return (
    <div className="relative min-w-0">
      <button type="button" aria-label={label} aria-pressed={picked} onClick={onPick} onDoubleClick={onDoubleClick} className="group block w-full min-w-0 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
        <span className={cn('relative block w-full overflow-hidden rounded-xl bg-background', aspect)}>
          {image && <img src={image} alt="" loading="lazy" className={cn('h-full w-full', fit === 'cover' ? 'object-cover' : 'object-contain')} />}
          {children}
          <span className={cn('absolute inset-0 rounded-xl ring-inset transition', picked ? 'ring-4 ring-(--pick)' : 'ring-2 ring-transparent group-hover:ring-foreground/40')} />
          {picked && <span className="absolute top-2 left-2 flex size-6 items-center justify-center rounded-full bg-(--pick) text-(--pick-foreground)"><CheckIcon className="size-4" strokeWidth={3} /></span>}
        </span>
        {name && <span title={name} className="mt-2 line-clamp-2 text-sm leading-snug font-medium [overflow-wrap:anywhere]">{name}</span>}
        {note && <span className="mt-1 line-clamp-2 text-xs text-muted-foreground">{note}</span>}
      </button>
      {corner}
    </div>
  )
}
