import { readCollection, writeCollection } from '../lib/storage'
import type { CellGroup, LocalUser, LocalUserDraft, ModuleRecord, ProductionEntry, ProductionEntryDraft, RouteLine, RouteLineDraft, TestResult, TraceabilityResult } from '../types'

type Collection = 'users' | 'cellEntries' | 'cellGroups' | 'routeLines' | 'modules' | 'scans'
type Doc = { id: string }

export type Scan = { id: string, value: string, createdAt: number }

function sortDocs<T>(docs: T[], sortBy: string, order: 'asc' | 'desc') {
  const key = (item: T) => String((item as Record<string, unknown>)[sortBy] ?? '')
  return docs.sort((a, b) => (order === 'asc' ? 1 : -1) * key(a).localeCompare(key(b)))
}

/** Drops undefined fields, as saving to a database through JSON would. */
const clean = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** The few operations the app needs, backed by the browser's localStorage. */
const store = {
  list: async <T extends Doc>(name: Collection, sortBy: string, order: 'asc' | 'desc') =>
    sortDocs(readCollection<T>(name), sortBy, order),
  /** Documents whose `field` equals `value`, newest first. */
  findBy: async <T extends Doc>(name: Collection, field: string, value: string) =>
    sortDocs(readCollection<T>(name).filter((item) => (item as Record<string, unknown>)[field] === value), 'createdAt', 'desc'),
  create: async <T extends Doc>(name: Collection, data: T) => {
    const saved = clean(data)
    writeCollection(name, [...readCollection<T>(name).filter((item) => item.id !== saved.id), saved])
    return saved
  },
  patch: async <T extends Doc>(name: Collection, id: string, changes: object) => {
    const items = readCollection<T>(name)
    const index = items.findIndex((item) => item.id === id)
    if (index < 0) throw new Error(`Record ${id} not found`)
    items[index] = clean({ ...items[index], ...changes })
    writeCollection(name, items)
    return items[index]
  },
  /** Overwrites an existing document. */
  replace: async <T extends Doc>(name: Collection, data: T) => {
    const saved = clean(data)
    writeCollection(name, readCollection<T>(name).map((item) => (item.id === saved.id ? saved : item)))
    return saved
  },
  remove: async (name: Collection, id: string) => {
    writeCollection(name, readCollection<Doc>(name).filter((item) => item.id !== id))
  },
}

export const usersApi = {
  findByEmpcode: async (empcode: string) => {
    const wanted = empcode.trim().toLowerCase()
    return readCollection<LocalUser>('users').find((user) => user.empcode.toLowerCase() === wanted) ?? null
  },
  findById: async (id: string) => readCollection<LocalUser>('users').find((user) => user.id === id) ?? null,
  create: (draft: LocalUserDraft, id: string = crypto.randomUUID()) =>
    store.create<LocalUser>('users', { ...draft, id, createdAt: new Date().toISOString() }),
  setPasswordHash: (id: string, passwordHash: string) => store.patch<LocalUser>('users', id, { passwordHash }),
}

export const entriesApi = {
  list: () => store.list<ProductionEntry>('cellEntries', 'createdAt', 'desc'),
  findByCell: (cell: string) => store.findBy<ProductionEntry>('cellEntries', 'cell', cell),
  remove: (id: string) => store.remove('cellEntries', id),
  update: (id: string, draft: ProductionEntryDraft) => store.patch<ProductionEntry>('cellEntries', id, draft),
  saveTestResult: (id: string, testResult: TestResult) =>
    store.patch<ProductionEntry>('cellEntries', id, { testResult }),
  /** Stores a traceability row from the production line report, and the module and pack the cell went into (module / pack report). */
  saveTraceability: (id: string, traceability: TraceabilityResult, links: { moduleCode?: string, packCode?: string } = {}) =>
    store.patch<ProductionEntry>('cellEntries', id, {
      traceability,
      ...(links.moduleCode && { moduleCode: links.moduleCode }),
      ...(links.packCode && { packCode: links.packCode }),
    }),
  /** Takes cells out of their module (the cells themselves are kept). */
  clearModule: (id: string) => store.patch<ProductionEntry>('cellEntries', id, { moduleCode: null }),
  /** Takes cells out of their pack (the cells and their modules are kept). */
  clearPack: (id: string) => store.patch<ProductionEntry>('cellEntries', id, { packCode: null }),
  create: (draft: ProductionEntryDraft) => {
    const now = new Date().toISOString()
    return store.create<ProductionEntry>('cellEntries', { ...draft, id: crypto.randomUUID(), dateTime: now, createdAt: now } as ProductionEntry)
  },
}

export const groupsApi = {
  list: () => store.list<CellGroup>('cellGroups', 'createdAt', 'desc'),
  create: (group: Pick<CellGroup, 'name' | 'entryIds' | 'createdBy'>) =>
    store.create<CellGroup>('cellGroups', { ...group, id: crypto.randomUUID(), createdAt: new Date().toISOString() }),
  rename: (id: string, name: string) => store.patch<CellGroup>('cellGroups', id, { name }),
  remove: (id: string) => store.remove('cellGroups', id),
}

export const modulesApi = {
  /** Record id for a module code. */
  idFor: (code: string) => encodeURIComponent(code),
  list: () => store.list<ModuleRecord>('modules', 'createdAt', 'desc'),
  /** Creates the record, or overwrites it when `exists`. */
  save: (record: ModuleRecord, exists: boolean) =>
    exists ? store.replace<ModuleRecord>('modules', record) : store.create<ModuleRecord>('modules', record),
  remove: (id: string) => store.remove('modules', id),
}

export const routesApi = {
  list: () => store.list<RouteLine>('routeLines', 'createdAt', 'asc'),
  create: (draft: RouteLineDraft & Pick<RouteLine, 'createdBy'>) =>
    store.create<RouteLine>('routeLines', { ...draft, id: crypto.randomUUID(), createdAt: new Date().toISOString() } as RouteLine),
  update: (id: string, draft: RouteLineDraft) =>
    store.patch<RouteLine>('routeLines', id, { ...draft, updatedAt: new Date().toISOString() }),
  remove: (id: string) => store.remove('routeLines', id),
}

/**
 * Inbox that lets the wireless scanner page deliver codes to the cell entry and modules pages.
 * With localStorage this only reaches other tabs of the same browser, not another device.
 */
export const scansApi = {
  send: async (value: string) => {
    const scan: Scan = { id: crypto.randomUUID(), value, createdAt: Date.now() }
    writeCollection('scans', [...readCollection<Scan>('scans'), scan].slice(-100))
    return scan
  },
  after: async (cursor: number) =>
    readCollection<Scan>('scans').filter((scan) => scan.createdAt > cursor).sort((a, b) => a.createdAt - b.createdAt),
}
