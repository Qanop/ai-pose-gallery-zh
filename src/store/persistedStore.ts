import { useEffect, useSyncExternalStore } from 'react'
import { idbRead, idbWrite } from '@/lib/idbStorage'

/** A small external store saved to IndexedDB. It never writes before the saved value has been read. */
export function createPersistedStore<T>(key: string, initial: T) {
  let state = initial
  let loaded = false
  let loading: Promise<void> | null = null
  let writes: Promise<void> = Promise.resolve()
  let queued: Promise<void> | null = null
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((listener) => listener())

  const ready = () => {
    loading ??= idbRead<T>(key).then((saved) => {
      if (saved !== undefined) state = saved
      loaded = true
      emit()
    }).catch((error) => {
      loading = null
      throw error
    })
    return loading
  }

  const apply = (change: (current: T) => T): Promise<void> => {
    const next = change(state)
    if (next === state) return writes
    state = next
    emit()
    // Changes made while a write is waiting share it: the write saves the latest state.
    queued ??= writes.catch(() => {}).then(() => {
      queued = null
      return idbWrite(key, state)
    })
    writes = queued
    return queued
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  return {
    ready,
    get: () => state,
    /**
     * Applied at once when loaded (controlled inputs depend on it).
     * Resolves once the change is on disk, so callers can report a full or blocked storage.
     */
    update(change: (current: T) => T): Promise<void> {
      if (!loaded) return ready().then(() => apply(change))
      return apply(change)
    },
    use(): { state: T; loaded: boolean } {
      const value = useSyncExternalStore(subscribe, () => state)
      const isLoaded = useSyncExternalStore(subscribe, () => loaded)
      useEffect(() => { void ready().catch(() => {}) }, [])
      return { state: value, loaded: isLoaded }
    },
  }
}
