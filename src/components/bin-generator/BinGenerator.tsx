import { useState, type ReactNode } from 'react'
import { ArrowRight, Check, Copy } from 'lucide-react'
import {
  LOCATIONS, MODULE_REVISIONS, MONTH_CODES, MONTH_NAMES, SHIFTS, SMART_TYPES,
  encode, findModule, lotKey, segments, validateFields,
  type BinFields, type Shift, type SmartType,
} from '../../lib/bin'
import type { BinHistoryApi } from '../../lib/binHistory'
import { copyText, downloadBinsCsv } from '../../lib/binExport'
import { BinStrip, BinText, StatusBadge } from './BinDisplay'

interface Form {
  series: string
  parallel: string
  capacity: string
  batteryCode: string
  smart: SmartType
  revision: string
  shift: Shift
  location: string
  date: string // yyyy-mm-dd
  autoSeq: boolean
  startSeq: string
  quantity: string
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const defaults = (): Form => ({
  series: '4',
  parallel: '1',
  capacity: '100',
  batteryCode: 'LVW',
  smart: 'S',
  revision: '00',
  shift: 'A',
  location: 'A',
  date: today(),
  autoSeq: true,
  startSeq: '1',
  quantity: '1',
})

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))
const digits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max)

const RECENT_COUNT = 5

export default function BinGenerator({ history, onSeeAll }: { history: BinHistoryApi; onSeeAll: () => void }) {
  const [form, setForm] = useState<Form>(defaults)
  const [result, setResult] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [copiedBin, setCopiedBin] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  const [y, m, d] = form.date.split('-').map(Number)
  const base: Omit<BinFields, 'sequence'> = {
    series: num(form.series),
    parallel: num(form.parallel),
    capacity: num(form.capacity),
    batteryCode: form.batteryCode.toUpperCase(),
    smart: form.smart,
    revision: form.revision.toUpperCase(),
    shift: form.shift,
    location: form.location,
    year: y,
    month: m,
    day: d,
  }

  const mod = findModule(form.revision)
  const moduleHint = mod && (mod.series !== base.series || mod.parallel !== base.parallel)
    ? `Note: Series/Parallel (${base.series}S${base.parallel}P) differ from this module (${mod.series}S${mod.parallel}P)`
    : `Revision code ${form.revision} · fills Series and Parallel`

  const baseErrors = validateFields({ ...base, sequence: 1 })
  const lot = baseErrors.length ? '' : lotKey(encode({ ...base, sequence: 1 }))
  const start = form.autoSeq ? (lot ? history.nextSequence(lot) : 1) : num(form.startSeq)
  const qty = num(form.quantity)
  const end = start + qty - 1

  const errors = [...baseErrors]
  if (form.autoSeq && start > 999) errors.push('This lot has used all 999 serial numbers.')
  else if (!Number.isInteger(start) || start < 1 || start > 999) errors.push('Serial number must be 1–999.')
  if (!Number.isInteger(qty) || qty < 1) errors.push('Quantity must be at least 1.')
  else if (end > 999) errors.push(`Quantity too large: serial number would reach ${end} (max 999). Max quantity here is ${999 - start + 1}.`)

  const preview = errors.length ? null : segments({ ...base, sequence: start })
  const clashes = errors.length ? [] : history.overlaps(lot, start, end)

  async function generate() {
    if (errors.length || saving) return
    const bins = Array.from({ length: qty }, (_, i) => encode({ ...base, sequence: start + i }))
    setSaving(true)
    try {
      // Only show the BINs once they are recorded, so nothing unrecorded gets used.
      await history.add({ lot, from: start, to: end, fields: base })
      setResult(bins)
      setCopied(false)
    } catch {
      // The error banner explains what went wrong.
    } finally {
      setSaving(false)
    }
  }

  // Newest BINs first: batches are stored newest first, BINs within a batch descending.
  const recent: { bin: string; createdAt: string }[] = []
  for (const b of history.batches) {
    for (let seq = b.to; seq >= b.from && recent.length < RECENT_COUNT; seq--)
      recent.push({ bin: encode({ ...b.fields, sequence: seq }), createdAt: b.createdAt })
    if (recent.length >= RECENT_COUNT) break
  }
  const totalIssued = history.batches.reduce((n, b) => n + b.to - b.from + 1, 0)

  async function copyOne(bin: string) {
    await copyText(bin)
    setCopiedBin(bin)
    setTimeout(() => setCopiedBin((c) => (c === bin ? null : c)), 1500)
  }

  async function copyAll() {
    await copyText(result.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const generateLabel = clashes.length
    ? 'Generate anyway'
    : qty === 1 ? 'Generate BIN' : `Generate ${Number.isInteger(qty) && qty > 0 ? qty : ''} BINs`

  return (
    <div className="bin-grid">
      <section className="bin-card bin-card--flush">
        <div className="bin-card-head">
          <h2>Battery details</h2>
          <p>Configure the module and production specifications</p>
        </div>
        <div className="bin-card-body">
          <Field label="Module revision" hint={moduleHint}>
            <select
              value={form.revision}
              onChange={(e) => {
                const next = findModule(e.target.value)
                if (next) setForm((f) => ({ ...f, revision: next.code, series: String(next.series), parallel: String(next.parallel) }))
              }}
            >
              {MODULE_REVISIONS.map((r) => <option key={r.code} value={r.code}>{r.code} — {r.name}</option>)}
            </select>
          </Field>

          <div className="bin-fields">
            <Field label="Series (S)" hint="1–999">
              <input inputMode="numeric" value={form.series} onChange={(e) => set('series', digits(e.target.value, 3))} />
            </Field>
            <Field label="Parallel (P)" hint="1–9">
              <input inputMode="numeric" value={form.parallel} onChange={(e) => set('parallel', digits(e.target.value, 1))} />
            </Field>
            <Field label="Capacity (Ah)" hint="1–999">
              <input inputMode="numeric" value={form.capacity} onChange={(e) => set('capacity', digits(e.target.value, 3))} />
            </Field>
            <Field label="Battery code" hint="3 chars">
              <input className="bin-mono" value={form.batteryCode}
                onChange={(e) => set('batteryCode', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))} />
            </Field>
            <Field label="Type">
              <select value={form.smart} onChange={(e) => set('smart', e.target.value as SmartType)}>
                {Object.entries(SMART_TYPES).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
              </select>
            </Field>
          </div>

          <h3 className="bin-section-title">Production</h3>
          <div className="bin-fields">
            <Field label="Manufacturing date" hint={Number.isFinite(m) ? `Month code ${MONTH_CODES[m - 1]} (${MONTH_NAMES[m - 1]})` : undefined}>
              <input type="date" min="2000-01-01" max="2099-12-31" value={form.date} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label="Shift">
              <select value={form.shift} onChange={(e) => set('shift', e.target.value as Shift)}>
                {SHIFTS.map((s) => <option key={s} value={s}>Shift {s}</option>)}
              </select>
            </Field>
            <Field label="Factory location">
              <select value={form.location} onChange={(e) => set('location', e.target.value)}>
                {Object.entries(LOCATIONS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
              </select>
            </Field>
            <Field label="Serial number" hint={form.autoSeq ? 'Next free number for this lot' : '1–999'}>
              <div className="bin-seq">
                <input inputMode="numeric" disabled={form.autoSeq}
                  value={form.autoSeq ? String(start) : form.startSeq}
                  onChange={(e) => set('startSeq', digits(e.target.value, 3))} />
                <label className="bin-check">
                  <input type="checkbox" checked={form.autoSeq}
                    onChange={(e) => setForm((f) => ({ ...f, autoSeq: e.target.checked, startSeq: e.target.checked ? f.startSeq : String(start) }))} />
                  Auto
                </label>
              </div>
            </Field>
            <Field label="Quantity" hint={Number.isInteger(start) ? `Max ${Math.max(0, 999 - start + 1)}` : undefined}>
              <input inputMode="numeric" value={form.quantity} onChange={(e) => set('quantity', digits(e.target.value, 3))} />
            </Field>
          </div>

          <div className="entry-form-footer">
            <button type="button" className="entry-cancel" onClick={() => setForm(defaults())}>Reset</button>
            <button type="button" className="entry-submit" disabled={errors.length > 0 || saving || history.loading} onClick={generate}>
              {history.loading ? 'Loading…' : saving ? 'Saving…' : generateLabel}
            </button>
          </div>
        </div>
      </section>

      <div className="bin-stack">
        <section className="bin-card">
          <h2 className="bin-card-title">Preview</h2>
          {preview ? (
            <>
              <BinStrip segments={preview} />
              <p className="bin-muted bin-note">
                {qty > 1 && Number.isInteger(end)
                  ? <>Range: <span className="bin-mono">{encode({ ...base, sequence: start })}</span> → <span className="bin-mono">{encode({ ...base, sequence: end })}</span></>
                  : 'Hover a segment to see what it means.'}
              </p>
            </>
          ) : (
            <ul className="bin-error-list">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          {clashes.length > 0 && (
            <div className="bin-alert bin-alert--warn">
              <strong>Already issued:</strong> serial numbers {clashes.map((c) => `${c.from}–${c.to}`).join(', ')} for this lot
              were generated before. Generating again will create duplicate BINs.
            </div>
          )}
        </section>

        {result.length > 0 && (
          <section className="bin-card">
            <div className="bin-card-row">
              <h2 className="bin-card-title">Generated ({result.length})</h2>
              <div className="bin-actions">
                <button type="button" className="bin-link-button" onClick={copyAll}>{copied ? 'Copied ✓' : 'Copy all'}</button>
                <button type="button" className="bin-link-button" onClick={() => downloadBinsCsv(result, `BIN_${result[0].slice(0, 22)}.csv`)}>Download CSV</button>
              </div>
            </div>
            <ol className="bin-result-list">
              {result.map((b, i) => (
                <li key={b}><span className="bin-muted">{i + 1}</span><BinText bin={b} /></li>
              ))}
            </ol>
          </section>
        )}

        <section className="bin-card">
          <h2 className="bin-card-title">Recent {recent.length > 0 && `(${recent.length})`}</h2>
          {recent.length === 0 ? (
            <p className="bin-muted">No BINs generated yet.</p>
          ) : (
            <ul className="bin-recent">
              {recent.map((r) => {
                const st = history.status[r.bin] ?? {}
                const state = st.cancelled ? 'cancelled' : st.allocated ? 'allocated' : 'available'
                return (
                  <li key={r.bin}>
                    <div className="bin-recent-main">
                      <span className={state === 'cancelled' ? 'bin-strike' : ''}><BinText bin={r.bin} dim={state !== 'available'} /></span>
                      <small>{new Date(r.createdAt).toLocaleString()}</small>
                    </div>
                    <StatusBadge state={state} />
                    <button type="button" className="icon-button" title="Copy BIN" aria-label={`Copy ${r.bin}`} onClick={() => copyOne(r.bin)}>
                      {copiedBin === r.bin ? <Check size={15} className="icon--green" /> : <Copy size={15} />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {totalIssued > 0 && (
            <div className="bin-card-foot">
              <button type="button" className="entry-submit bin-small-submit" onClick={onSeeAll}>
                See all {totalIssued} <ArrowRight size={15} />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="entry-field bin-field">
      <span>{label}</span>
      {children}
      {hint && <small className="bin-hint">{hint}</small>}
    </label>
  )
}
