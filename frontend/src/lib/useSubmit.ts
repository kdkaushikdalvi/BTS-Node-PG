import { useState, type FormEvent } from 'react'
import { ApiError } from './storage'

/** Runs a form's action, tracking whether it is busy and the message to show if it fails. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (reason) {
      // Below 500 the server's message is written for the user.
      setError(reason instanceof ApiError && reason.status < 500 ? reason.message : 'Could not reach the server. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, onSubmit }
}
