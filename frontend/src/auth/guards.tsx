import { Navigate, Outlet, useLocation } from 'react-router-dom'
import AuthCard from '../components/AuthCard'
import { STORAGE_HINT } from '../lib/storage'
import { useAuth } from './AuthContext'

function Waiting() {
  const { status, retry } = useAuth()
  if (status === 'error') {
    return (
      <AuthCard eyebrow="CONNECTION PROBLEM" title="Can’t reach the server" description={STORAGE_HINT}>
        <button className="registration-submit registration-submit--full" type="button" onClick={retry}>Try again</button>
      </AuthCard>
    )
  }
  return <main className="registration-page" role="status" aria-label="Loading"><span className="loader" /></main>
}

/** Pages for signed-in users; others go to the login page and come back afterwards. */
export function RequireLogin() {
  const { status, user } = useAuth()
  const location = useLocation()
  if (status !== 'ready') return <Waiting />
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
}

/** Login and sign-up: signed-in users are sent on to the page they wanted. */
export function GuestOnly() {
  const { status, user } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  if (status !== 'ready') return <Waiting />
  return user ? <Navigate to={from} replace /> : <Outlet />
}
