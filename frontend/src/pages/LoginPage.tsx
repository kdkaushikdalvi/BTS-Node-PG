import { useState } from 'react'
import { LockKeyhole, UserRound } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AuthCard, { AuthField } from '../components/AuthCard'
import { useSubmit } from '../lib/useSubmit'

export default function LoginPage() {
  const { login } = useAuth()
  const location = useLocation()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  // Once signed in, the GuestOnly route moves on to the page the user wanted.
  const { busy, error, onSubmit } = useSubmit(() => login(name, password))

  return (
    <AuthCard eyebrow="WELCOME BACK" title="Log in" description="Enter your employee code or email, and your password.">
      <form className="registration-form" onSubmit={onSubmit}>
        <AuthField id="login" label="Employee code or email" icon={<UserRound size={17} className="icon icon--blue" />} autoComplete="username" autoCapitalize="none" autoFocus value={name} onChange={setName} placeholder="Your employee code or email" />
        <AuthField id="password" label="Password" icon={<LockKeyhole size={17} className="icon icon--purple" />} type="password" autoComplete="current-password" value={password} onChange={setPassword} placeholder="Your password" />
        <Link className="registration-forgot" to="/forgot-password">Forgot password?</Link>
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="registration-submit" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="registration-footer">New here? <Link to="/registration" state={location.state}>Create an account</Link></p>
    </AuthCard>
  )
}
