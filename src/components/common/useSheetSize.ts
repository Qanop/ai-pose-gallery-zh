import { useState } from 'react'

export interface SheetSize { min: number; max: number; /** Width of a picture in rem. */ size: number; setSize: (size: number) => void }

/** The size of the pictures on a sheet, remembered on this computer. */
export function useSheetSize(key: string, { min, max, usual }: { min: number; max: number; usual: number }): SheetSize {
  const [size, setSize] = useState(() => {
    try { const saved = Number(localStorage.getItem(key)); return saved >= min && saved <= max ? saved : usual } catch { return usual }
  })
  return { min, max, size, setSize: (next) => { setSize(next); try { localStorage.setItem(key, String(next)) } catch { /* Then it only lasts for this visit. */ } } }
}
