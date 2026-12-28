import { apiRequest, deleteRecord, listCollection, patchRecord, putRecord } from '../lib/storage'
import type { CellGroup, ModuleRecord, ProductionEntry, ProductionEntryDraft, RouteLine, RouteLineDraft, TestResult, TraceabilityResult, User } from '../types'

type Collection = 'cellEntries' | 'cellGroups' | 'routeLines' | 'modules' | 'scans'
type Doc = { id: string }

export type Scan = { id: string, value: string, createdAt: number }

/** Drops undefined fields, as saving through JSON does. */
const clean = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** The few operations the app needs, backed by the backend's PostgreSQL store. */
const store = {
  list: <T extends Doc>(name: Collection, sortBy: string, order: 'asc' | 'desc') =>
    listCollection<T>(name, { sort: sortBy, order }),
  /** Documents whose `field` equals `value`, newest first. */
  findBy: <T extends Doc>(name: Collection, field: string, value: string) =>
    listCollection<T>(name, { field, value, sort: 'createdAt', order: 'desc' }),
  create: <T extends Doc>(name: Collection, data: T) => putRecord<T>(name, clean(data)),
  patch: <T extends Doc>(name: Collection, id: string, changes: object) => patchRecord<T>(name, id, clean(changes)),
  /** Overwrites an existing document. */
  replace: <T extends Doc>(name: Collection, data: T) => putRecord<T>(name, clean(data)),
  remove: (name: Collection, id: string) => deleteRecord(name, id),
}

/** Accounts. The session is kept in a cookie set by the backend. */
export const authApi = {
  me: () => apiRequest<User>('GET', 'auth/me'),
  register: (details: { name: string; empcode: string; email: string; password: string }) =>
    apiRequest<User>('POST', 'auth/register', details),
  login: (login: string, password: string) => apiRequest<User>('POST', 'auth/login', { login, password }),
  logout: () => apiRequest<void>('POST', 'auth/logout'),
  /** `emailConfigured` is false when the server writes reset links to its log instead of emailing them. */
  forgotPassword: (email: string) => apiRequest<{ emailConfigured: boolean }>('POST', 'auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => apiRequest<void>('POST', 'auth/reset-password', { token, password }),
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
  /** Creates the record, or overwrites it when it exists. */
  save: (record: ModuleRecord, _exists: boolean) => store.replace<ModuleRecord>('modules', record),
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
 * Inbox that lets the wireless scanner page (e.g. on a phone) deliver codes to the cell entry
 * and modules pages on another device, through the backend.
 */
export const scansApi = {
  send: (value: string) => {
    const scan: Scan = { id: crypto.randomUUID(), value, createdAt: Date.now() }
    return putRecord<Scan>('scans', scan)
  },
  after: (cursor: number) => listCollection<Scan>('scans', { after: cursor, sort: 'createdAt', order: 'asc' }),
}
