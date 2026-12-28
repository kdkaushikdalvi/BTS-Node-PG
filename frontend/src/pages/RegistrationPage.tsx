import { useState } from 'react'
import { LockKeyhole, Mail, UserRound } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AuthCard, { AuthField } from '../components/AuthCard'
import { useSubmit } from '../lib/useSubmit'

export default function RegistrationPage() {
  const { register } = useAuth()
  const location = useLocation()
  const [name, setName] = useState('')
  const [empcode, setEmpcode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Signing up also logs in; the GuestOnly route then opens the app.
  const { busy, error, onSubmit } = useSubmit(() => register({ name, empcode, email, password }))

  return (
    <AuthCard eyebrow="A FRESH START" title="Create your account" description="Add your details to start using the app.">
      <form className="registration-form" onSubmit={onSubmit}>
        <AuthField id="name" label="Name" icon={<UserRound size={17} className="icon icon--blue" />} autoComplete="name" autoFocus maxLength={80} value={name} onChange={setName} placeholder="Your full name" />
        <AuthField id="empcode" label="Employee code" icon={<span className="empcode-icon">#</span>} autoComplete="off" autoCapitalize="none" maxLength={40} value={empcode} onChange={setEmpcode} placeholder="Your employee code" />
        <AuthField id="email" label="Email" icon={<Mail size={17} className="icon icon--teal" />} type="email" autoComplete="email" maxLength={254} value={email} onChange={setEmail} placeholder="For resetting your password" />
        <AuthField id="password" label="Password" icon={<LockKeyhole size={17} className="icon icon--purple" />} type="password" autoComplete="new-password" minLength={8} maxLength={200} value={password} onChange={setPassword} placeholder="At least 8 characters" />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="registration-submit" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="registration-footer">Already have an account? <Link to="/login" state={location.state}>Log in</Link></p>
    </AuthCard>
  )
}
