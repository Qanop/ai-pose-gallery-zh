import { useState } from 'react'

const KEY = 'pose_atlas_open_sections_v1'

function read(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

/** Remembers in this browser whether a section is open. `initial` counts until the user decides. */
export function useFold(id: string, initial: boolean) {
  const [choice, setChoice] = useState<boolean | undefined>(() => read()[id])
  const open = choice ?? initial
  const onToggle = () => {
    setChoice(!open)
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: !open }))
    } catch {
      // Private mode or a full storage: the choice then only lasts for this visit.
    }
  }
  return { open, onToggle }
}
