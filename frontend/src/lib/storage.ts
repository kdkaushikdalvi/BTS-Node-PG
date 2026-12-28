/** Client for the backend's PostgreSQL document store: one collection of JSON records per kind of data. */

/** Backend base URL. Defaults to `/api`, which the Vite dev server proxies to the backend. */
const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api'

/** What to check when reading or saving fails, for error messages. */
export const STORAGE_HINT = 'Check that the backend server and PostgreSQL are running.'

type Doc = { id: string }

export type ListQuery = {
  sort?: string
  order?: 'asc' | 'desc'
  /** Only records whose `field` equals `value`. */
  field?: string
  value?: string
  /** Only records whose numeric `createdAt` is greater than this. */
  after?: number
}

/** Sent on `window` when the server refuses a data request because nobody is signed in. */
export const SIGNED_OUT_EVENT = 'bts:signed-out'

/** The server answered with an error. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/** Calls the backend; `path` is relative to the API's base URL. */
export async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}/${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { error?: string } | null
    throw new ApiError(response.status, detail?.error ?? `Request failed (${response.status})`)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    return await apiRequest<T>(method, `collections/${path}`, body)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
    throw error
  }
}

const recordPath = (name: string, id: string) => `${encodeURIComponent(name)}/${encodeURIComponent(id)}`

export function listCollection<T>(name: string, query: ListQuery = {}): Promise<T[]> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value))
  const search = params.toString()
  return request<T[]>('GET', `${encodeURIComponent(name)}${search ? `?${search}` : ''}`)
}

/** Creates the record, or overwrites it if one with this id exists. */
export const putRecord = <T extends Doc>(name: string, doc: T) => request<T>('PUT', recordPath(name, doc.id), doc)

/** Creates or overwrites many records in one transaction. */
export const putRecords = <T extends Doc>(name: string, docs: T[]) =>
  docs.length ? request<T[]>('POST', `${encodeURIComponent(name)}/bulk`, docs) : Promise.resolve([] as T[])

/** Merges `changes` into an existing record; rejects if there is none. */
export const patchRecord = <T extends Doc>(name: string, id: string, changes: object) =>
  request<T>('PATCH', recordPath(name, id), changes)

export const deleteRecord = (name: string, id: string) => request<void>('DELETE', recordPath(name, id))

/** Removes every record of the collection. */
export const clearCollection = (name: string) => request<void>('DELETE', encodeURIComponent(name))

/**
 * Calls `onChange` periodically and when the window regains focus, so changes made on other
 * devices or tabs show up.
 */
export function subscribeCollection(_name: string, onChange: () => void, intervalMs = 5000) {
  const timer = window.setInterval(() => { if (document.visibilityState === 'visible') onChange() }, intervalMs)
  window.addEventListener('focus', onChange)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', onChange)
  }
}
