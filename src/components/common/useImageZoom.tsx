import { useState } from 'react'
import { ImageViewer } from './ImageViewer'

/** Opens one image of a list; the others are reachable with the arrows. */
export type OpenZoom = (url: string, all?: string[]) => void

export function useImageZoom() {
  const [view, setView] = useState<{ url: string; all: string[] } | null>(null)
  const open: OpenZoom = (url, all = [url]) => setView(url ? { url, all } : null)
  const step = (by: number) => setView((current) => {
    if (!current) return null
    const { url, all } = current
    return { all, url: all[(all.indexOf(url) + by + all.length) % all.length] }
  })
  const many = (view?.all.length ?? 0) > 1
  const viewer = (
    <ImageViewer
      imageUrl={view?.url}
      open={view !== null}
      onOpenChange={(next) => !next && setView(null)}
      onPrevious={many ? () => step(-1) : undefined}
      onNext={many ? () => step(1) : undefined}
    />
  )
  return { open, viewer }
}
