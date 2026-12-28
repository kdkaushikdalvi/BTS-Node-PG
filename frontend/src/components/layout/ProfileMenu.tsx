import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, IdCard, LogOut, Mail } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.trim().slice(0, 2)).toUpperCase()
}

/** Avatar button with the signed-in user's details and log out. */
export default function ProfileMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  // Close on outside click/tap, Escape, or when focus leaves the menu.
  useEffect(() => {
    if (!open) return
    const closeIfOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('focusin', closeIfOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('focusin', closeIfOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  if (!user) return null

  return (
    <div className="profile-menu-wrap" ref={menuRef}>
      <button className="profile-menu-trigger" aria-label="Open profile menu" aria-expanded={open} onClick={() => { setError(''); setOpen(!open) }}>
        <span className="profile-initials" aria-hidden="true">{initials(user.name)}</span><ChevronDown size={14} />
      </button>
      {open && (
        <div className="profile-dropdown profile-dropdown-rich">
          <div className="profile-card">
            <span className="profile-card-avatar" aria-hidden="true">{initials(user.name)}</span>
            <div className="profile-card-text"><strong>{user.name}</strong></div>
          </div>
          <dl className="profile-details">
            <div className="profile-detail">
              <span className="profile-detail-icon profile-detail-icon--blue" aria-hidden="true"><IdCard size={16} /></span>
              <dt>Employee code</dt>
              <dd title={user.empcode}>{user.empcode}</dd>
            </div>
            <div className="profile-detail">
              <span className="profile-detail-icon profile-detail-icon--purple" aria-hidden="true"><Mail size={16} /></span>
              <dt>Email</dt>
              <dd title={user.email}>{user.email}</dd>
            </div>
          </dl>
          <div className="profile-menu-actions">
            {error && <p className="entry-status entry-error" role="alert">{error}</p>}
            <button className="profile-dropdown-item profile-logout" onClick={() => { logout().catch(() => setError('Could not log out. Please try again.')) }}>
              <span className="profile-action-icon" aria-hidden="true"><LogOut size={15} /></span>
              <span className="profile-action-label">Log out</span>
              <ChevronRight size={15} className="profile-action-arrow" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
