import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Copy } from 'lucide-react'
import { LOCATIONS, MONTH_CODES, MONTH_NAMES, SHIFTS, type Shift } from '../../lib/bin'
import type { Sequenced } from '../../lib/codeFormat'
import type { CodeHistoryApi } from '../../lib/codeHistory'
import { copyText, downloadBinsCsv } from '../../lib/binExport'
import { BinStrip, BinText, StatusBadge } from './BinDisplay'

const RECENT_COUNT = 5
/** Most codes one Generate can issue. */
export const MAX_QUANTITY = 100

export const num = (s: string) => (s.trim() === '' ? NaN : Number(s))
export const digits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max)

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface CodeGeneratorProps<F extends Sequenced> {
  history: CodeHistoryApi<F>
  onSeeAll: () => void
  title: string
  subtitle: string
  /** Every field but the serial number, from the format's form. */
  base: Omit<F, 'sequence'>
  /** Problems with `base`; nothing is generated while there are any. */
  baseErrors: string[]
  /** Format fields shown at the top of the card. */
  details: ReactNode
  /** Format fields shown in the Production row, before serial number and quantity. */
  production: ReactNode
  onReset: () => void
}

/** Serial numbers, quantity, preview, generated list and recent codes: the parts every format shares. */
export default function CodeGenerator<F extends Sequenced>({
  history, onSeeAll, title, subtitle, base, baseErrors, details, production, onReset,
}: CodeGeneratorProps<F>) {
  const { format } = history
  const name = format.name
  const max = format.maxSequence
  const [autoSeq, setAutoSeq] = useState(true)
  const [startSeq, setStartSeq] = useState('1')
  const [quantity, setQuantity] = useState('1')
  const [result, setResult] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [generated, setGenerated] = useState(false)
  const generatedCardRef = useRef<HTMLElement>(null)

  const withSeq = (sequence: number) => ({ ...base, sequence }) as F
  const lot = baseErrors.length ? '' : format.encode(withSeq(1)).slice(0, format.lotLength)
  const start = autoSeq ? (lot ? history.nextSequence(lot) : 1) : num(startSeq)
  const qty = num(quantity)
  const end = start + qty - 1
  // Limited by MAX_QUANTITY and by the serial numbers left in this lot.
  const maxQty = Math.max(0, Math.min(MAX_QUANTITY, max - start + 1))

  const errors = [...baseErrors]
  if (autoSeq && start > max) errors.push(`This lot has used all ${max} serial numbers.`)
  else if (!Number.isInteger(start) || start < 1 || start > max) errors.push(`Serial number must be 1–${max}.`)
  if (!Number.isInteger(qty) || qty < 1) errors.push('Quantity must be at least 1.')
  else if (qty > MAX_QUANTITY) errors.push(`Quantity can be at most ${MAX_QUANTITY} per generate.`)
  else if (end > max) errors.push(`Quantity too large: serial number would reach ${end} (max ${max}). Max quantity here is ${max - start + 1}.`)

  const preview = errors.length ? null : format.segments(withSeq(start))
  const clashes = errors.length ? [] : history.overlaps(lot, start, end)

  async function generate() {
    if (errors.length || saving) return
    setGenerated(false)
    setResult([])
    const codes = Array.from({ length: qty }, (_, i) => format.encode(withSeq(start + i)))
    setSaving(true)
    try {
      // Only show the codes once they are recorded, so nothing unrecorded gets used.
      await Promise.all([
        history.add({ lot, from: start, to: end, fields: base }),
        new Promise((resolve) => window.setTimeout(resolve, 650)),
      ])
      setResult(codes)
      setCopied(false)
      setGenerated(true)
      window.setTimeout(() => setGenerated(false), 2000)
    } catch {
      // The error banner explains what went wrong.
    } finally {
      setSaving(false)
    }
  }

  function reset() {
    setAutoSeq(true)
    setStartSeq('1')
    setQuantity('1')
    onReset()
  }

  // Newest codes first: batches are stored newest first, codes within a batch descending.
  const recent: { code: string; createdAt: string }[] = []
  for (const b of history.batches) {
    for (let seq = b.to; seq >= b.from && recent.length < RECENT_COUNT; seq--)
      recent.push({ code: format.encode({ ...b.fields, sequence: seq } as F), createdAt: b.createdAt })
    if (recent.length >= RECENT_COUNT) break
  }
  const totalIssued = history.batches.reduce((n, b) => n + b.to - b.from + 1, 0)

  useEffect(() => {
    if (result.length === 0) return
    generatedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [result])

  async function copyOne(code: string) {
    await copyText(code)
    setCopiedCode(code)
    setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1500)
  }

  async function copyAll() {
    await copyText(result.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const generateLabel = clashes.length
    ? 'Generate anyway'
    : qty === 1 ? `Generate ${name}` : `Generate ${Number.isInteger(qty) && qty > 0 ? qty : ''} ${name}s`

  return (
    <div className="bin-grid">
      <section className="bin-card bin-card--flush">
        <div className="bin-card-head">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="bin-card-body">
          {details}

          <h3 className="bin-section-title">Production</h3>
          <div className="bin-fields">
            {production}
            <Field label="Serial number" hint={autoSeq ? 'Next free number for this lot' : `1–${max}`}>
              <div className="bin-seq">
                <input inputMode="numeric" disabled={autoSeq}
                  value={autoSeq ? String(start) : startSeq}
                  onChange={(e) => setStartSeq(digits(e.target.value, String(max).length))} />
                <label className="bin-check">
                  <input type="checkbox" checked={autoSeq}
                    onChange={(e) => {
                      if (!e.target.checked) setStartSeq(String(start))
                      setAutoSeq(e.target.checked)
                    }} />
                  Auto
                </label>
              </div>
            </Field>
            <Field label="Quantity" hint={Number.isInteger(start) ? `Max ${maxQty}` : `Max ${MAX_QUANTITY}`}>
              <input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(digits(e.target.value, String(MAX_QUANTITY).length))} />
            </Field>
          </div>

          <div className="entry-form-footer">
            <button type="button" className="entry-cancel" onClick={reset}>Reset</button>
            <button type="button" className={`entry-submit bin-generate-button${generated ? ' is-generated' : ''}`} disabled={errors.length > 0 || saving || history.loading || generated} onClick={generate}>
              {history.loading ? 'Loading…' : saving ? 'Saving…' : generated ? <><Check size={16} /> Generated</> : generateLabel}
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
                  ? <>Range: <span className="bin-mono">{format.encode(withSeq(start))}</span> → <span className="bin-mono">{format.encode(withSeq(end))}</span></>
                  : 'Hover a segment to see what it means.'}
              </p>
            </>
          ) : (
            <ul className="bin-error-list">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          {clashes.length > 0 && (
            <div className="bin-alert bin-alert--warn">
              <strong>Already issued:</strong> serial numbers {clashes.map((c) => `${c.from}–${c.to}`).join(', ')} for this lot
              were generated before. Generating again will create duplicate {name}s.
            </div>
          )}
        </section>

        {(result.length > 0 || saving) && (
          <section ref={generatedCardRef} className={`bin-card${generated ? ' bin-card--attention' : ''}`}>
            <div className="bin-card-row">
              <h2 className="bin-card-title bin-generated-title">
                Generated ({saving ? qty : result.length})
                {generated && <Check className="bin-generated-check" size={18} aria-label="Generated successfully" />}
              </h2>
              {!saving && <div className="bin-actions">
                <button type="button" className="bin-link-button" onClick={copyAll}>{copied ? 'Copied ✓' : 'Copy all'}</button>
                <button type="button" className="bin-link-button"
                  onClick={() => downloadBinsCsv(result, `${name}_${result[0].slice(0, format.lotLength)}.csv`, name)}>Download CSV</button>
              </div>}
            </div>
            {saving ? (
              <div className="bin-result-loading" role="status" aria-live="polite">
                <span className="bin-result-spinner" aria-hidden="true" />
                <span>Generating new {name} numbers…</span>
              </div>
            ) : (
              <ol className="bin-result-list bin-result-list--attention">
                {result.map((c, i) => (
                  <li key={c}><span className="bin-muted">{i + 1}</span><BinText bin={c} lotLength={format.lotLength} /></li>
                ))}
              </ol>
            )}
          </section>
        )}

        <section className="bin-card">
          <div className="bin-card-row bin-recent-head">
            <h2 className="bin-card-title">Recent {recent.length > 0 && `(${recent.length})`}</h2>
            {totalIssued > 0 && (
              <button type="button" className="bin-link-button" onClick={onSeeAll}>
                See all {totalIssued} <ArrowRight size={15} />
              </button>
            )}
          </div>
          {recent.length === 0 ? (
            <p className="bin-muted">No {name}s generated yet.</p>
          ) : (
            <ul className="bin-recent">
              {recent.map((r) => {
                const st = history.status[r.code] ?? {}
                const state = st.cancelled ? 'cancelled' : st.allocated ? 'allocated' : 'available'
                return (
                  <li key={r.code}>
                    <div className="bin-recent-main">
                      <span className={state === 'cancelled' ? 'bin-strike' : ''}>
                        <BinText bin={r.code} lotLength={format.lotLength} dim={state !== 'available'} />
                      </span>
                      <small>{new Date(r.createdAt).toLocaleString()}</small>
                    </div>
                    <StatusBadge state={state} />
                    <button type="button" className="icon-button" title={`Copy ${name}`} aria-label={`Copy ${r.code}`} onClick={() => copyOne(r.code)}>
                      {copiedCode === r.code ? <Check size={15} className="icon--green" /> : <Copy size={15} />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
      {generated && (
        <div className="bin-generated-toast" role="status" aria-live="polite">
          <Check size={17} aria-hidden="true" />
          <span>{result.length} {name}{result.length === 1 ? '' : 's'} generated successfully</span>
        </div>
      )}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="entry-field bin-field">
      <span>{label}</span>
      {children}
      {hint && <small className="bin-hint">{hint}</small>}
    </label>
  )
}

export interface ProductionForm {
  date: string // yyyy-mm-dd
  shift: Shift
  location: string
}

/** Manufacturing date, shift and factory location: the same for every format. */
export function ProductionFields({ form, onChange, locations = LOCATIONS }: {
  form: ProductionForm
  onChange: (patch: Partial<ProductionForm>) => void
  locations?: Record<string, string>
}) {
  const m = Number(form.date.split('-')[1])
  return (
    <>
      <Field label="Manufacturing date" hint={m >= 1 && m <= 12 ? `Month code ${MONTH_CODES[m - 1]} (${MONTH_NAMES[m - 1]})` : undefined}>
        <input type="date" min="2000-01-01" max="2099-12-31" value={form.date} onChange={(e) => onChange({ date: e.target.value })} />
      </Field>
      <Field label="Shift">
        <select value={form.shift} onChange={(e) => onChange({ shift: e.target.value as Shift })}>
          {SHIFTS.map((s) => <option key={s} value={s}>Shift {s}</option>)}
        </select>
      </Field>
      <Field label="Factory location">
        <select value={form.location} onChange={(e) => onChange({ location: e.target.value })}>
          {Object.entries(locations).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
        </select>
      </Field>
    </>
  )
}

/** yyyy-mm-dd → year, month, day (NaN when empty). */
export function dateParts(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}
