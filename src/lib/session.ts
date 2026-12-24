import type { LocalUser } from '../types'

export type SessionUser = Pick<LocalUser, 'id' | 'name' | 'empcode'> & {
  /** ISO time of login; missing for sessions created before this was added. */
  loginAt?: string
}

// UI profile cache only; account records and credentials remain in the database/Auth.
// The cache is intentionally cleared by a page reload and never persisted in browser storage.
let currentSession: SessionUser | null = null

export function saveSession(user: Pick<LocalUser, 'id' | 'name' | 'empcode'>) {
  const session: SessionUser = { id: user.id, name: user.name, empcode: user.empcode, loginAt: new Date().toISOString() }
  currentSession = session
}

export function getSession(): SessionUser | null {
  return currentSession
}

export function getUserInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function hasSession() {
  return currentSession !== null
}

export function clearSession() {
  currentSession = null
}
