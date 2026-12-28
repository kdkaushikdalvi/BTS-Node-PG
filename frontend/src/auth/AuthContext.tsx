import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, SIGNED_OUT_EVENT } from '../lib/storage'
import { authApi } from '../services/api'
import type { User } from '../types'

/** `loading` until the server has said who is signed in; `error` if it could not be reached. */
type Status = 'loading' | 'ready' | 'error'

interface AuthValue {
  status: Status
  user: User | null
  /** Asks the server again who is signed in. */
  retry: () => void
  login: (login: string, password: string) => Promise<void>
  register: (details: { name: string; empcode: string; email: string; password: string }) => Promise<void>
  logout: () => Promise<void>
  /** Forgets the user in this tab, when the server has already ended the session. */
  clear: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

/** Holds the signed-in user. The session itself is an HttpOnly cookie that scripts cannot read. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [user, setUser] = useState<User | null>(null)

  const retry = useCallback(() => {
    setStatus('loading')
    authApi.me().then(
      (current) => { setUser(current); setStatus('ready') },
      (error) => {
        setUser(null)
        setStatus(error instanceof ApiError && error.status === 401 ? 'ready' : 'error')
      },
    )
  }, [])

  useEffect(() => { retry() }, [retry])

  const clear = useCallback(() => setUser(null), [])

  // The session expired or was ended elsewhere: any refused request brings back the login page.
  useEffect(() => {
    window.addEventListener(SIGNED_OUT_EVENT, clear)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, clear)
  }, [clear])

  const value = useMemo<AuthValue>(() => ({
    status,
    user,
    retry,
    clear,
    login: async (login, password) => setUser(await authApi.login(login, password)),
    register: async (details) => setUser(await authApi.register(details)),
    logout: async () => { await authApi.logout(); setUser(null) },
  }), [status, user, retry, clear])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
