import { useState } from 'react'
import { Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import AuthCard, { AuthField } from '../components/AuthCard'
import { useSubmit } from '../lib/useSubmit'
import { authApi } from '../services/api'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [result, setResult] = useState<{ emailConfigured: boolean } | null>(null)
  const { busy, error, onSubmit } = useSubmit(async () => setResult(await authApi.forgotPassword(email)))
  const footer = <p className="registration-footer"><Link to="/login">Back to log in</Link></p>

  if (result) {
    return (
      <AuthCard
        eyebrow="PASSWORD RESET"
        title={result.emailConfigured ? 'Check your email' : 'Ask your administrator'}
        description={result.emailConfigured
          ? <>If <strong>{email.trim()}</strong> has an account, a reset link is on its way. It works for 30 minutes.</>
          : <>This server can’t send email yet. If <strong>{email.trim()}</strong> has an account, its reset link is in the backend server log. It works for 30 minutes.</>}
      >
        {footer}
      </AuthCard>
    )
  }

  return (
    <AuthCard eyebrow="PASSWORD RESET" title="Forgot password?" description="Enter the email you signed up with to get a link for choosing a new password.">
      <form className="registration-form" onSubmit={onSubmit}>
        <AuthField id="email" label="Email" icon={<Mail size={17} className="icon icon--teal" />} type="email" autoComplete="email" autoFocus value={email} onChange={setEmail} placeholder="Your email address" />
        {error && <p className="registration-error" role="alert">{error}</p>}
        <button className="registration-submit" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      {footer}
    </AuthCard>
  )
}
