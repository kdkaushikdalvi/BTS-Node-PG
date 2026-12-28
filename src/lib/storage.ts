/** Browser localStorage as the app's only data store: one JSON array per collection. */

const PREFIX = 'bts:'

/** What to check when reading or saving fails, for error messages. */
export const STORAGE_HINT = 'Browser storage may be full or blocked (private browsing).'

export function readCollection<T>(name: string): T[] {
  try {
    const raw = localStorage.getItem(PREFIX + name)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed as T[] : []
  } catch {
    return []
  }
}

/** Throws if the browser refuses the write (e.g. storage quota exceeded). */
export function writeCollection<T>(name: string, items: T[]) {
  localStorage.setItem(PREFIX + name, JSON.stringify(items))
}

/** Calls `onChange` when another tab of this browser changes the collection. */
export function subscribeCollection(name: string, onChange: () => void) {
  const handler = (event: StorageEvent) => {
    if (event.key === PREFIX + name || event.key === null) onChange()
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}

/** Removes every collection the app stored. */
export function clearAllCollections() {
  Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => localStorage.removeItem(key))
}
