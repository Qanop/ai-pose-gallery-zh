import { useEffect, useSyncExternalStore } from 'react'
import { idbRead, idbWrite } from '@/lib/idbStorage'

/**
 * Tells other open tabs which value was saved. Without it a tab that was opened earlier saved its old state over the
 * newer one, and groups and shots disappeared.
 */
const tabs = typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pose_atlas_saved')
const savedElsewhere = new Map<string, () => void>()
tabs?.addEventListener('message', ({ data }) => { savedElsewhere.get(data)?.() })

/** A small external store saved to IndexedDB. It never writes before the saved value has been read. */
export function createPersistedStore<T>(key: string, initial: T) {
  let state = initial
  let loaded = false
  /** Counts own changes, so a value of another tab never replaces a newer one of this tab. */
  let changes = 0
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
    changes++
    emit()
    // Changes made while a write is waiting share it: the write saves the latest state.
    queued ??= writes.catch(() => {}).then(() => {
      queued = null
      return idbWrite(key, state)
    }).then(() => { tabs?.postMessage(key) })
    writes = queued
    return queued
  }

  savedElsewhere.set(key, () => {
    if (!loaded || queued) return
    const before = changes
    void idbRead<T>(key).then((saved) => {
      if (saved === undefined || changes !== before) return
      state = saved
      emit()
    }).catch(() => {})
  })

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
