import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AuthCard, { AuthField } from '../components/AuthCard'
import { ApiError } from '../lib/storage'
import { useSubmit } from '../lib/useSubmit'
import { authApi } from '../services/api'

/** Opened from the emailed link, `/reset-password#token=…`. */
export default function ResetPasswordPage() {
  const { clear } = useAuth()
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async () => {
    if (password !== confirm) throw new ApiError(400, 'The passwords do not match.')
    await authApi.resetPassword(token, password)
    clear() // The server signed out every device, including this one.
    setDone(true)
  })

  if (done) {
    return (
      <AuthCard eyebrow="PASSWORD RESET" title="Password changed" description="Log in with your new password to continue.">
        <Link className="registration-submit" to="/login" replace>Go to log in</Link>
      </AuthCard>
    )
  }

  if (!token) {
    return (
      <AuthCard eyebrow="PASSWORD RESET" title="Link incomplete" description="Open the full link from your email, or ask for a new one.">
        <Link className="registration-submit" to="/forgot-password">Get a new link</Link>
      </AuthCard>
    )
  }

  const icon = <LockKeyhole size={17} className="icon icon--purple" />
  return (
    <AuthCard eyebrow="PASSWORD RESET" title="Choose a new password" description="You will be logged out on all your devices.">
      <form className="registration-form" onSubmit={onSubmit}>
        <AuthField id="password" label="New password" icon={icon} type="password" autoComplete="new-password" autoFocus minLength={8} maxLength={200} value={password} onChange={setPassword} placeholder="At least 8 characters" />
        <AuthField id="confirm" label="Confirm new password" icon={icon} type="password" autoComplete="new-password" value={confirm} onChange={setConfirm} placeholder="Type it again" />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="registration-submit" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
      <p className="registration-footer"><Link to="/forgot-password">Get a new link</Link></p>
    </AuthCard>
  )
}
