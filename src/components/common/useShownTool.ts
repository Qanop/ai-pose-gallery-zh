import { type RefObject, useEffect, useRef } from 'react'

/** Keeps the chosen button of a rail that scrolls sideways in view. Only the rail moves, never the page. */
export function useShownTool(tool: string): RefObject<HTMLElement | null> {
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = rail.current
    const button = nav?.querySelector('[aria-pressed="true"]')
    if (!nav || !button) return
    const box = nav.getBoundingClientRect(), at = button.getBoundingClientRect()
    nav.scrollLeft += at.left + at.width / 2 - (box.left + box.width / 2)
  }, [tool])
  return rail
}
