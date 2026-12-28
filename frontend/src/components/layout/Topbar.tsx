import { useState } from 'react'
import { ExternalLink, Menu, RefreshCw } from 'lucide-react'
import ProfileMenu from './ProfileMenu'

interface TopbarProps {
  title: string
  onOpenMenu: () => void
}

export default function Topbar({ title, onOpenMenu }: TopbarProps) {
  const [cacheMessage, setCacheMessage] = useState('')
  const [cleaningCache, setCleaningCache] = useState(false)

  async function cleanCache() {
    if (cleaningCache) return
    setCleaningCache(true)
    setCacheMessage('')
    try {
      const clean = async () => {
        if ('caches' in window) {
          const cacheNames = await window.caches.keys()
          await Promise.all(cacheNames.map((cacheName) => window.caches.delete(cacheName)))
        }
        if ('serviceWorker' in navigator) {
          const registrations = await navigator.serviceWorker.getRegistrations()
          await Promise.all(registrations.map((registration) => registration.unregister()))
        }
      }
      await Promise.all([clean(), new Promise((resolve) => window.setTimeout(resolve, 1000))])
      setCacheMessage('Cache cleared')
    } catch {
      setCacheMessage('Could not clear cache')
    } finally {
      setCleaningCache(false)
    }
    window.setTimeout(() => setCacheMessage(''), 3000)
  }

  return (
    <header className="topbar">
      <button className="icon-button menu-button" aria-label="Open menu" onClick={onOpenMenu}><Menu size={19} /></button>
      <div className="breadcrumbs"><span>My workspace</span><span className="crumb-slash">/</span><strong>{title}</strong></div>
      <div className="topbar-right">
        <a className="live-app-link" href="https://dcnt-cell-tracking.web.app/" target="_blank" rel="noreferrer">
          <span>Live app</span><ExternalLink size={15} aria-hidden="true" />
        </a>
        <button className="topbar-refresh-button" type="button" onClick={() => void cleanCache()} disabled={cleaningCache}>
          <RefreshCw size={15} className={cleaningCache ? 'is-spinning' : ''} />
          <span>Refresh</span>
        </button>
        <ProfileMenu />
      </div>
      {cleaningCache && (
        <div className="cache-refresh-overlay" role="status" aria-live="polite">
          <div className="cache-refresh-indicator">
            <span className="cache-refresh-spinner" aria-hidden="true" />
            <strong>Refreshing</strong>
            <span>Clearing browser cache…</span>
          </div>
        </div>
      )}
      {!cleaningCache && cacheMessage && <div className="cache-refresh-toast" role="status">{cacheMessage}</div>}
    </header>
  )
}
