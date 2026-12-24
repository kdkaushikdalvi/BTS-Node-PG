import { useState, type FormEvent } from 'react'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'
import Modal from '../Modal'
import { auth } from '../../lib/firebase'

const MIN_LENGTH = 8

function messageFor(cause: unknown) {
  const code = (cause as { code?: string } | null)?.code
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Your current password is not correct.'
    case 'auth/weak-password':
      return `Choose a stronger password (at least ${MIN_LENGTH} characters).`
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.'
    case 'auth/network-request-failed':
      return 'No connection. Check your network and try again.'
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
      return 'Your session has expired. Log out, log in again, then change your password.'
    default:
      return 'Could not change the password. Try again.'
  }
}

/** Changes the signed-in user's Firebase Auth password after confirming the current one. */
export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const user = auth?.currentUser ?? null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (next.length < MIN_LENGTH) return setError(`The new password must be at least ${MIN_LENGTH} characters.`)
    if (next !== confirm) return setError('The new passwords do not match.')
    if (next === current) return setError('The new password must be different from the current one.')
    if (!user?.email) return setError('You are not signed in. Log in again, then change your password.')

    setSaving(true)
    try {
      // Firebase only lets a recently signed-in user change the password, so confirm the current one first.
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current))
      await updatePassword(user, next)
      setDone(true)
    } catch (cause) {
      setError(messageFor(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Change password" eyebrow="ACCOUNT" onClose={onClose}>
      {!auth ? (
        <>
          <p className="entry-status">Passwords can only be changed when the app is connected to Firebase. Local preview mode has no passwords.</p>
          <div className="entry-form-actions"><button className="entry-submit" type="button" onClick={onClose}>Close</button></div>
        </>
      ) : done ? (
        <>
          <p className="entry-status" role="status">Your password has been changed. Use the new password next time you log in.</p>
          <div className="entry-form-actions"><button className="entry-submit" type="button" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <form className="entry-edit-form" onSubmit={(event) => void submit(event)}>
          <label className="entry-field">
            <span>Current password</span>
            <input type="password" autoComplete="current-password" required autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
          <label className="entry-field">
            <span>New password</span>
            <input type="password" autoComplete="new-password" required minLength={MIN_LENGTH} placeholder={`At least ${MIN_LENGTH} characters`} value={next} onChange={(e) => setNext(e.target.value)} />
          </label>
          <label className="entry-field">
            <span>Confirm new password</span>
            <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {error && <p className="entry-status entry-error" role="alert">{error}</p>}
          <div className="entry-form-actions">
            <button className="entry-cancel" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="entry-submit" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Change password'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}
