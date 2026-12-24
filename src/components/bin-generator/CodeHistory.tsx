import { useState } from 'react'
import { Ban, Check, Copy, Download, Printer, RotateCcw, Search, Trash2, X } from 'lucide-react'
import type { Sequenced } from '../../lib/codeFormat'
import type { CodeHistoryApi } from '../../lib/codeHistory'
import { copyText, downloadRowsCsv } from '../../lib/binExport'
import { BinText, StatusBadge, type BinState } from './BinDisplay'
import Modal from '../Modal'

const PAGE = 20

type StatusFilter = 'all' | BinState

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'Available' },
  { value: 'allocated', label: 'Allocated' },
  { value: 'cancelled', label: 'Cancelled' },
]

/** Local calendar date as yyyy-mm-dd (matches <input type="date"> values). */
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return dayKey(d)
}

const PRESETS: { label: string; range: () => [string, string] }[] = [
  { label: 'Today', range: () => [daysAgo(0), daysAgo(0)] },
  { label: 'Last 7 days', range: () => [daysAgo(6), daysAgo(0)] },
  { label: 'This month', range: () => [dayKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), daysAgo(0)] },
]

interface Row {
  bin: string
  createdAt: string
}

export default function CodeHistory<F extends Sequenced>({ history }: { history: CodeHistoryApi<F> }) {
  const { format, batches, status, updateStatus, clear } = history
  const name = format.name
  const [copiedBin, setCopiedBin] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  // Allocation ticks not saved yet, by code.
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [page, setPage] = useState({ key: '', n: 1 })
  const [saving, setSaving] = useState(false)
  const [pendingStatus, setPendingStatus] = useState<{ bin: string; cancelled: boolean } | null>(null)
  const [clearOpen, setClearOpen] = useState(false)

  // One row per code, newest first (batches are stored newest first; codes within a batch descending).
  const rows: Row[] = batches.flatMap((b) =>
    Array.from({ length: b.to - b.from + 1 }, (_, i) => ({ bin: format.encode({ ...b.fields, sequence: b.to - i } as F), createdAt: b.createdAt })),
  )

  const fmt = (iso: string) => new Date(iso).toLocaleString()
  const isAllocated = (bin: string) => pending[bin] ?? !!status[bin]?.allocated
  const stateOf = (bin: string): BinState => (status[bin]?.cancelled ? 'cancelled' : isAllocated(bin) ? 'allocated' : 'available')

  function stage(bin: string, allocated: boolean) {
    setPending((prev) => {
      const next = { ...prev }
      if (allocated === !!status[bin]?.allocated) delete next[bin]
      else next[bin] = allocated
      return next
    })
  }

  async function saveAllocations() {
    setSaving(true)
    try {
      await updateStatus(Object.fromEntries(Object.entries(pending).map(([bin, allocated]) => [bin, { allocated }])))
      setPending({})
    } catch {
      // Keep the pending changes so the user can retry; the error banner explains why.
    } finally {
      setSaving(false)
    }
  }

  async function setCancelled(bin: string, cancelled: boolean) {
    try {
      await updateStatus({ [bin]: cancelled ? { cancelled: true, allocated: false } : { cancelled: false } })
      setPending((prev) => {
        const next = { ...prev }
        delete next[bin]
        return next
      })
    } catch {
      // Error banner shown.
    }
  }

  const q = query.trim().toUpperCase()
  // If the dates are entered backwards, treat them as a range anyway.
  const [lo, hi] = fromDate && toDate && fromDate > toDate ? [toDate, fromDate] : [fromDate, toDate]
  const hasDate = lo !== '' || hi !== ''

  // Search + date range; the status filter is applied on top so its counts stay meaningful.
  const matched = rows.filter((r) => {
    const day = dayKey(new Date(r.createdAt))
    return (!lo || day >= lo) && (!hi || day <= hi) && (!q || r.bin.includes(q) || fmt(r.createdAt).toUpperCase().includes(q))
  })
  const visible = matched.filter((r) => filter === 'all' || stateOf(r.bin) === filter)
  const isFiltered = q !== '' || filter !== 'all' || hasDate
  const countOf = (f: StatusFilter) => (f === 'all' ? matched.length : matched.filter((r) => stateOf(r.bin) === f).length)

  function clearFilters() {
    setQuery('')
    setFilter('all')
    setFromDate('')
    setToDate('')
  }

  async function copy(bin: string) {
    await copyText(bin)
    setCopiedBin(bin)
    setTimeout(() => setCopiedBin((c) => (c === bin ? null : c)), 1500)
  }

  function exportVisible() {
    downloadRowsCsv(
      [name, 'Created Date', 'Allocated', 'Cancelled'],
      visible.map((r) => [r.bin, fmt(r.createdAt), isAllocated(r.bin) ? 'Yes' : 'No', status[r.bin]?.cancelled ? 'Yes' : 'No']),
      isFiltered ? `${name}_history_filtered.csv` : `${name}_history.csv`,
    )
  }

  function printVisible() {
    const win = window.open('', '_blank')
    if (!win) return
    const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
    const body = visible.map((r) => `<tr><td>${esc(r.bin)}</td><td>${esc(stateOf(r.bin))}</td><td>${esc(fmt(r.createdAt))}</td></tr>`).join('')
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${name} History</title>
      <style>body{font:14px Arial,sans-serif;color:#0f172a;padding:24px}h1{font-size:20px;margin:0 0 16px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#f1f5f9}td:first-child{font-family:monospace}</style>
      </head><body><h1>Issued ${name}s (${visible.length})</h1><table><thead><tr><th>${name}</th><th>Status</th><th>Created</th></tr></thead><tbody>${body}</tbody></table></body></html>`)
    win.document.close()
    win.focus()
    win.print()
  }

  async function clearAll() {
    try {
      await clear()
      setPending({})
      setClearOpen(false)
    } catch {
      // Error banner shown.
    }
  }

  // Paging: back to the first page whenever the filters change.
  const pageKey = `${q}|${filter}|${lo}|${hi}`
  const currentPage = page.key === pageKey ? page.n : 1
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE))
  const shown = visible.slice((currentPage - 1) * PAGE, currentPage * PAGE)

  // Header checkbox acts on every matching, non-cancelled code.
  const allocatable = visible.filter((r) => !status[r.bin]?.cancelled)
  const allSelected = allocatable.length > 0 && allocatable.every((r) => isAllocated(r.bin))
  const someSelected = allocatable.some((r) => isAllocated(r.bin))
  const pendingCount = Object.keys(pending).length

  if (rows.length === 0) {
    return (
      <section className="bin-card">
        <h2 className="bin-card-title">Issued {name}s</h2>
        <p className="bin-muted">No {name}s generated yet.</p>
      </section>
    )
  }

  return (
    <div className="bin-stack">
      <section className="bin-card">
        <div className="bin-filters">
          <div className="entries-search bin-search">
            <Search size={16} />
            <input placeholder={`Search ${name} or date… e.g. ${format.example.slice(0, 5)}, 12/24`} value={query} spellCheck={false}
              onChange={(e) => setQuery(e.target.value)} aria-label={`Search ${name}s`} />
            {query && <button type="button" className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}
          </div>
          <div className="bin-segmented" role="tablist" aria-label="Status filter">
            {FILTERS.map((f) => (
              <button key={f.value} type="button" role="tab" aria-selected={filter === f.value}
                className={filter === f.value ? 'is-active' : ''} onClick={() => setFilter(f.value)}>
                {f.label} <span>{countOf(f.value)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="bin-filters bin-filters--dates">
          <label className="entry-field bin-field">
            <span>Created from</span>
            <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label className="entry-field bin-field">
            <span>Created to</span>
            <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} />
          </label>
          <div className="bin-presets">
            {PRESETS.map((p) => {
              const [f, t] = p.range()
              return (
                <button key={p.label} type="button" className={fromDate === f && toDate === t ? 'is-active' : ''}
                  onClick={() => { setFromDate(f); setToDate(t) }}>
                  {p.label}
                </button>
              )
            })}
            {hasDate && <button type="button" className="bin-presets-clear" onClick={() => { setFromDate(''); setToDate('') }}>Clear dates</button>}
          </div>
        </div>
      </section>

      <div className="bin-toolbar">
        <span className="bin-muted">{isFiltered ? `Showing ${visible.length} of ${rows.length}` : `${rows.length} ${name}s`}</span>
        <div className="bin-actions">
          <button type="button" className="bin-link-button" onClick={printVisible} disabled={visible.length === 0}><Printer size={15} /> Print</button>
          <button type="button" className="bin-link-button" onClick={exportVisible} disabled={visible.length === 0}>
            <Download size={15} /> {isFiltered ? `Export ${visible.length} shown` : 'Export all'}
          </button>
          <button type="button" className="bin-link-button bin-link-button--danger" onClick={() => setClearOpen(true)}><Trash2 size={15} /> Clear history</button>
        </div>
      </div>

      <section className="bin-card bin-card--flush">
        {visible.length === 0 ? (
          <p className="bin-empty">
            No {name}s match your filters. <button type="button" className="bin-link-button" onClick={clearFilters}>Clear filters</button>
          </p>
        ) : (
          <div className="bin-table-wrap bin-table-wrap--scroll">
            <table className="bin-table bin-table--history">
              <thead>
                <tr>
                  <th className="bin-col-check">
                    <input type="checkbox" checked={allSelected} disabled={allocatable.length === 0}
                      ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected }}
                      title={allSelected ? `Unallocate all matching ${name}s` : `Allocate all matching ${name}s`}
                      aria-label={allSelected ? `Unallocate all matching ${name}s` : `Allocate all matching ${name}s`}
                      onChange={(e) => allocatable.forEach((r) => stage(r.bin, e.target.checked))} />
                  </th>
                  <th>{name}</th>
                  <th>Status</th>
                  <th className="bin-col-right">Created</th>
                  <th className="bin-col-right"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const cancelled = !!status[r.bin]?.cancelled
                  const state = stateOf(r.bin)
                  const allocated = isAllocated(r.bin)
                  const d = new Date(r.createdAt)
                  return (
                    <tr key={r.bin} className={`bin-row bin-row--${state}${r.bin in pending ? ' is-pending' : ''}`}
                      onClick={() => !cancelled && stage(r.bin, !allocated)}>
                      <td className="bin-col-check" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={allocated} disabled={cancelled}
                          title={cancelled ? `Cancelled ${name}s cannot be allocated` : allocated ? 'Unmark allocated' : 'Mark as allocated'}
                          aria-label={`Allocated: ${r.bin}`}
                          onChange={(e) => stage(r.bin, e.target.checked)} />
                      </td>
                      <td>
                        <span className={cancelled ? 'bin-strike' : ''}><BinText bin={r.bin} lotLength={format.lotLength} dim={cancelled} /></span>
                      </td>
                      <td><StatusBadge state={state} /></td>
                      <td className="bin-col-right bin-nowrap">
                        {d.toLocaleDateString()} <small className="bin-muted">{d.toLocaleTimeString()}</small>
                      </td>
                      <td className="bin-col-right bin-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="icon-button bin-row-action" title={`Copy ${name}`} aria-label={`Copy ${r.bin}`} onClick={() => copy(r.bin)}>
                          {copiedBin === r.bin ? <Check size={15} className="icon--green" /> : <Copy size={15} />}
                        </button>
                        {cancelled ? (
                          <button type="button" className="icon-button bin-row-action" title={`Restore ${name}`} aria-label={`Restore ${r.bin}`} onClick={() => setPendingStatus({ bin: r.bin, cancelled: false })}>
                            <RotateCcw size={15} />
                          </button>
                        ) : (
                          <button type="button" className="icon-button bin-row-action" title={`Cancel ${name}`} aria-label={`Cancel ${r.bin}`} onClick={() => setPendingStatus({ bin: r.bin, cancelled: true })}>
                            <Ban size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {visible.length > 0 && (
        <div className="bin-toolbar">
          <span className="bin-muted">
            Showing <strong>{(currentPage - 1) * PAGE + 1}–{Math.min(currentPage * PAGE, visible.length)}</strong> of {visible.length} · Click a row to toggle allocation
          </span>
          {totalPages > 1 && (
            <div className="bin-actions">
              <button type="button" className="entry-cancel bin-small" disabled={currentPage <= 1}
                onClick={() => setPage({ key: pageKey, n: currentPage - 1 })}>Previous</button>
              <span className="bin-muted">Page {currentPage} of {totalPages}</span>
              <button type="button" className="entry-cancel bin-small" disabled={currentPage >= totalPages}
                onClick={() => setPage({ key: pageKey, n: currentPage + 1 })}>Next</button>
            </div>
          )}
        </div>
      )}

      <div className="bin-save-bar">
        {pendingCount > 0 && <span className="bin-muted">{pendingCount} unsaved change{pendingCount === 1 ? '' : 's'}</span>}
        <button type="button" className="entry-cancel" disabled={pendingCount === 0} onClick={() => setPending({})}>Discard</button>
        <button type="button" className="entry-submit" disabled={pendingCount === 0 || saving} onClick={saveAllocations}>{saving ? 'Saving…' : 'Save'}</button>
      </div>

      {pendingStatus && (
        <Modal title={pendingStatus.cancelled ? `Cancel this ${name}?` : `Restore this ${name}?`} onClose={() => setPendingStatus(null)}>
          <div className="delete-dialog">
            <p>{pendingStatus.cancelled
              ? <><strong>{pendingStatus.bin}</strong> will be marked cancelled and will no longer count as available.</>
              : <><strong>{pendingStatus.bin}</strong> will be available again.</>}</p>
            <div className="entry-form-footer">
              <button className="entry-cancel" type="button" onClick={() => setPendingStatus(null)}>Go back</button>
              <button className="entry-submit danger-button" type="button" onClick={async () => { const action = pendingStatus; setPendingStatus(null); await setCancelled(action.bin, action.cancelled) }}>
                {pendingStatus.cancelled ? 'Cancel code' : 'Restore code'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {clearOpen && (
        <Modal title={`Clear all ${name} history?`} onClose={() => setClearOpen(false)}>
          <div className="delete-dialog">
            <p>This removes all issued {name}s and status records for every user. Serial numbers will restart from 001. This cannot be undone.</p>
            <div className="entry-form-footer">
              <button className="entry-cancel" type="button" onClick={() => setClearOpen(false)}>Keep history</button>
              <button className="entry-submit danger-button" type="button" onClick={() => void clearAll()}>Clear history</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
