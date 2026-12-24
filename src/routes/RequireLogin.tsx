import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { clearSession, getSession, hasSession, saveSession } from '../lib/session'
import { onAuthStateChanged } from 'firebase/auth'
import { auth, firebaseEnabled } from '../lib/firebase'
import { usersApi } from '../services/api'

export default function RequireLogin({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(!firebaseEnabled)
  const [firebaseUser, setFirebaseUser] = useState(Boolean(auth?.currentUser))

  useEffect(() => {
    if (!firebaseEnabled || !auth) return
    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(Boolean(user))
      if (!user) {
        clearSession()
        setAuthReady(true)
        return
      }
      try {
        const profile = await usersApi.findById(user.uid)
        if (profile) saveSession(profile)
        else clearSession()
      } finally {
        setAuthReady(true)
      }
    })
  }, [])

  if (!authReady) return <div className="entries-state"><span className="loader" /> Checking sign-in...</div>
  const valid = hasSession() && Boolean(getSession()) && (!firebaseEnabled || firebaseUser)
  return valid ? <>{children}</> : <Navigate to="/login" replace />
}
