import { useState, type FormEvent } from 'react'
import Modal from '../Modal'
import { hashPassword } from '../../lib/auth'
import { getSession } from '../../lib/session'
import { usersApi } from '../../services/api'

const MIN_LENGTH = 8

/** Changes the signed-in user's password after confirming the current one. */
export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (next.length < MIN_LENGTH) return setError(`The new password must be at least ${MIN_LENGTH} characters.`)
    if (next !== confirm) return setError('The new passwords do not match.')
    if (next === current) return setError('The new password must be different from the current one.')
    const session = getSession()
    if (!session) return setError('You are not signed in. Log in again, then change your password.')

    setSaving(true)
    try {
      const user = await usersApi.findById(session.id)
      if (!user) return setError('Your account was not found. Log in again, then change your password.')
      if (user.passwordHash !== await hashPassword(current)) return setError('Your current password is not correct.')
      await usersApi.setPasswordHash(user.id, await hashPassword(next))
      setDone(true)
    } catch {
      setError('Could not change the password. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Change password" eyebrow="ACCOUNT" onClose={onClose}>
      {done ? (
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
