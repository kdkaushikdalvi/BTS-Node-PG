import type { Segment } from '../../lib/codeFormat'

const range = (s: Segment) => (s.start === s.end ? String(s.start) : `${s.start}–${s.end}`)

/** The code split into coloured segments; hover one to see what it means. */
export function BinStrip({ segments }: { segments: Segment[] }) {
  return (
    <div className="bin-strip">
      {segments.map((s) => (
        <span key={s.key} className={`bin-seg bin-seg--${s.key}`} title={`${s.label} (${range(s)}): ${s.meaning}`}>
          {s.value}
        </span>
      ))}
    </div>
  )
}

export function SegmentTable({ segments }: { segments: Segment[] }) {
  return (
    <div className="bin-table-wrap">
      <table className="bin-table">
        <thead>
          <tr>
            <th>Position</th>
            <th>Field</th>
            <th>Value</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          {segments.map((s) => (
            <tr key={s.key}>
              <td className="bin-muted">{range(s)}</td>
              <td>{s.label}</td>
              <td><span className={`bin-seg bin-seg--sm bin-seg--${s.key}`}>{s.value}</span></td>
              <td>{s.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A code with its serial number (everything after the lot) emphasised. */
export function BinText({ bin, lotLength, dim = false }: { bin: string; lotLength: number; dim?: boolean }) {
  return (
    <span className={`bin-code${dim ? ' bin-code--dim' : ''}`}>
      {bin.slice(0, lotLength)}<strong>{bin.slice(lotLength)}</strong>
    </span>
  )
}

export type BinState = 'available' | 'allocated' | 'cancelled'

const BADGE_LABEL: Record<BinState, string> = { available: 'Available', allocated: 'Allocated', cancelled: 'Cancelled' }

export function StatusBadge({ state }: { state: BinState }) {
  return <span className={`bin-badge bin-badge--${state}`}><span className="bin-badge-dot" />{BADGE_LABEL[state]}</span>
}
